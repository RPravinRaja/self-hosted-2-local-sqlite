/// <reference lib="webworker" />

import { type EncryptedEnvelope, EncryptedEnvelopeSchema } from '$common/schemas';

export type CryptoWorkerRequest =
  | {
      readonly id: number;
      readonly type: 'encrypt';
      readonly data: Uint8Array;
      readonly passphrase: string;
    }
  | {
      readonly id: number;
      readonly type: 'decrypt';
      readonly envelope: EncryptedEnvelope;
      readonly passphrase: string;
    };

export type CryptoWorkerResponse =
  | { readonly id: number; readonly ok: true; readonly result: EncryptedEnvelope | Uint8Array }
  | { readonly id: number; readonly ok: false; readonly error: string };

const PBKDF2_ITERATIONS = 600_000;
const MIN_PASSPHRASE_LENGTH = 8;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(encoded: string): Uint8Array<ArrayBuffer> {
  let binary: string;
  try {
    binary = atob(encoded);
  } catch {
    throw new Error('Encrypted backup contains invalid base64 data.');
  }
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

async function encryptBytes(data: Uint8Array, passphrase: string): Promise<EncryptedEnvelope> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS, ['encrypt']);
  const plainBuffer =
    data.byteOffset === 0 &&
    data.byteLength === data.buffer.byteLength &&
    data.buffer instanceof ArrayBuffer
      ? data.buffer
      : new Uint8Array(data).buffer;
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBuffer);

  return {
    version: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

async function decryptBytes(
  rawEnvelope: EncryptedEnvelope,
  passphrase: string,
): Promise<Uint8Array> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }

  const parsed = EncryptedEnvelopeSchema.safeParse(rawEnvelope);
  if (!parsed.success) {
    throw new Error('Invalid encrypted backup envelope.');
  }

  const envelope = parsed.data;
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);

  if (salt.byteLength !== SALT_BYTES || iv.byteLength !== IV_BYTES) {
    throw new Error('Invalid encrypted backup parameters.');
  }
  if (ciphertext.byteLength <= GCM_TAG_BYTES) {
    throw new Error('Encrypted backup payload is truncated.');
  }

  const key = await deriveKey(passphrase, salt, envelope.iterations, ['decrypt']);

  try {
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return new Uint8Array(decrypted);
  } catch {
    throw new Error('Decryption failed — incorrect passphrase or corrupted file.');
  }
}

self.addEventListener('message', (event: MessageEvent<CryptoWorkerRequest>) => {
  const req = event.data;

  void (async () => {
    try {
      if (req.type === 'encrypt') {
        const result = await encryptBytes(req.data, req.passphrase);
        self.postMessage({ id: req.id, ok: true, result } satisfies CryptoWorkerResponse);
      } else {
        const result = await decryptBytes(req.envelope, req.passphrase);
        self.postMessage({ id: req.id, ok: true, result } satisfies CryptoWorkerResponse, [
          result.buffer,
        ]);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      self.postMessage({ id: req.id, ok: false, error: message } satisfies CryptoWorkerResponse);
    }
  })();
});
