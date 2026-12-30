import type { EncryptedEnvelope } from '$common/schemas';
import type { CryptoWorkerRequest, CryptoWorkerResponse } from './crypto.worker';

let worker: Worker | null = null;
let nextId = 1;

const pending = new Map<
  number,
  {
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
  }
>();

function resetWorker(err: Error): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const entry of pending.values()) {
    entry.reject(err);
  }
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not available in this environment.');
  }

  worker = new Worker(new URL('./crypto.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (event: MessageEvent<CryptoWorkerResponse>) => {
    const res = event.data;
    const entry = pending.get(res.id);
    if (!entry) return;
    pending.delete(res.id);

    if (res.ok) {
      entry.resolve(res.result);
    } else {
      entry.reject(new Error(res.error));
    }
  });

  worker.addEventListener('error', (event) => {
    resetWorker(new Error(event.message || 'Crypto worker error'));
  });

  worker.addEventListener('messageerror', () => {
    resetWorker(new Error('Crypto worker message serialization error'));
  });

  return worker;
}

export function encryptPayload(data: Uint8Array, passphrase: string): Promise<EncryptedEnvelope> {
  const id = nextId++;
  const copy = new Uint8Array(data);
  const instance = getWorker();

  return new Promise<EncryptedEnvelope>((resolve, reject) => {
    pending.set(id, {
      resolve: (val) => resolve(val as EncryptedEnvelope),
      reject,
    });
    const req: CryptoWorkerRequest = { id, type: 'encrypt', data: copy, passphrase };
    try {
      instance.postMessage(req, [copy.buffer]);
    } catch (error: unknown) {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export function decryptPayload(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<Uint8Array> {
  const id = nextId++;
  const instance = getWorker();

  return new Promise<Uint8Array>((resolve, reject) => {
    pending.set(id, {
      resolve: (val) => resolve(val as Uint8Array),
      reject,
    });
    const req: CryptoWorkerRequest = { id, type: 'decrypt', envelope, passphrase };
    try {
      instance.postMessage(req);
    } catch (error: unknown) {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
