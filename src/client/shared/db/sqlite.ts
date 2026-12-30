import type {
  DbWorkerPayload,
  DbWorkerRequest,
  DbWorkerResponse,
  StorageBackend,
} from './db.worker';

export type SqlParam = string | number | null | Uint8Array;
export type { StorageBackend };

const SYNC_CHANNEL = 'app-sqlite-sync';
const FOLLOWER_RPC_TIMEOUT_MS = 15_000;
const LEADER_LOCK_NAME = 'app-self-hosted-sqlite-opfs-lock';

type ChannelMessage =
  | { readonly type: 'db-changed'; readonly from: string; readonly at: number }
  | { readonly type: 'leader-ping'; readonly from: string }
  | { readonly type: 'leader-ready'; readonly leaderId: string }
  | {
      readonly type: 'rpc-req';
      readonly reqId: string;
      readonly from: string;
      readonly to: string;
      readonly payload: DbWorkerPayload;
    }
  | {
      readonly type: 'rpc-res';
      readonly reqId: string;
      readonly to: string;
      readonly ok: true;
      readonly result: unknown;
    }
  | {
      readonly type: 'rpc-res';
      readonly reqId: string;
      readonly to: string;
      readonly ok: false;
      readonly error: string;
    };

const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;

let role: 'pending' | 'leader' | 'follower' = 'pending';
let currentLeaderId: string | null = null;
let electionStarted = false;

let worker: Worker | null = null;
let channel: BroadcastChannel | null = null;
let nextLocalId = 1;
let nextRpcId = 1;
let initPromise: Promise<{ backend: StorageBackend }> | null = null;

const workerPending = new Map<
  number,
  {
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
  }
>();

const followerPending = new Map<
  string,
  {
    payload: DbWorkerPayload;
    targetLeaderId: string;
    timer: ReturnType<typeof globalThis.setTimeout>;
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
  }
>();

const leaderWaiters = new Set<() => void>();
const changeListeners = new Set<() => void>();

function isMutatingPayload(payload: DbWorkerPayload): boolean {
  return payload.type === 'exec' || payload.type === 'import' || payload.type === 'reset';
}

function notifyChangeListeners(): void {
  for (const listener of changeListeners) {
    listener();
  }
}

function notifyLeaderWaiters(): void {
  for (const resolve of leaderWaiters) {
    resolve();
  }
  leaderWaiters.clear();
}

function broadcastDbChange(): void {
  notifyChangeListeners();
  getSyncChannel()?.postMessage({
    type: 'db-changed',
    from: TAB_ID,
    at: Date.now(),
  } satisfies ChannelMessage);
}

function resetWorker(err: Error): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  initPromise = null;
  for (const entry of workerPending.values()) {
    entry.reject(err);
  }
  workerPending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not available in this environment.');
  }

  worker = new Worker(new URL('./db.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (event: MessageEvent<DbWorkerResponse>) => {
    const res = event.data;
    const entry = workerPending.get(res.id);
    if (!entry) return;
    workerPending.delete(res.id);

    if (res.ok) {
      entry.resolve(res.result);
    } else {
      entry.reject(new Error(res.error));
    }
  });

  worker.addEventListener('error', (event) => {
    resetWorker(new Error(event.message || 'SQLite worker error'));
  });

  worker.addEventListener('messageerror', () => {
    resetWorker(new Error('SQLite worker message serialization error'));
  });

  return worker;
}

function sendToLocalWorker<T>(payload: DbWorkerPayload): Promise<T> {
  const id = nextLocalId++;
  const instance = getWorker();

  let workerPayload: DbWorkerPayload = payload;
  let transfer: Transferable[] = [];
  if (payload.type === 'import') {
    const copy = new Uint8Array(payload.bytes);
    workerPayload = { type: 'import', bytes: copy };
    transfer = [copy.buffer];
  }

  return new Promise<T>((resolve, reject) => {
    workerPending.set(id, {
      resolve: (val) => resolve(val as T),
      reject,
    });
    try {
      instance.postMessage({ ...workerPayload, id } satisfies DbWorkerRequest, transfer);
    } catch (error: unknown) {
      workerPending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function retryFollowerRequestsForNewLeader(): void {
  for (const [reqId, entry] of followerPending.entries()) {
    if (role === 'leader') {
      globalThis.clearTimeout(entry.timer);
      followerPending.delete(reqId);
      sendToLocalWorker(entry.payload)
        .then((res) => {
          if (isMutatingPayload(entry.payload)) {
            broadcastDbChange();
          }
          entry.resolve(res);
        })
        .catch((err: unknown) => {
          entry.reject(err instanceof Error ? err : new Error(String(err)));
        });
    } else if (currentLeaderId && entry.targetLeaderId !== currentLeaderId) {
      entry.targetLeaderId = currentLeaderId;
      getSyncChannel()?.postMessage({
        type: 'rpc-req',
        reqId,
        from: TAB_ID,
        to: currentLeaderId,
        payload: entry.payload,
      } satisfies ChannelMessage);
    }
  }
}

function handleChannelMessage(raw: unknown): void {
  if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
  const msg = raw as ChannelMessage;

  switch (msg.type) {
    case 'db-changed':
      if (msg.from !== TAB_ID) {
        notifyChangeListeners();
      }
      break;

    case 'leader-ping':
      if (role === 'leader') {
        getSyncChannel()?.postMessage({
          type: 'leader-ready',
          leaderId: TAB_ID,
        } satisfies ChannelMessage);
      }
      break;

    case 'leader-ready':
      if (msg.leaderId !== TAB_ID && role !== 'leader') {
        role = 'follower';
        currentLeaderId = msg.leaderId;
        notifyLeaderWaiters();
        retryFollowerRequestsForNewLeader();
      }
      break;

    case 'rpc-req':
      if (role !== 'leader' || msg.to !== TAB_ID) return;
      void sendToLocalWorker(msg.payload)
        .then((result) => {
          if (isMutatingPayload(msg.payload)) {
            broadcastDbChange();
          }
          getSyncChannel()?.postMessage({
            type: 'rpc-res',
            reqId: msg.reqId,
            to: msg.from,
            ok: true,
            result,
          } satisfies ChannelMessage);
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          getSyncChannel()?.postMessage({
            type: 'rpc-res',
            reqId: msg.reqId,
            to: msg.from,
            ok: false,
            error: message,
          } satisfies ChannelMessage);
        });
      break;

    case 'rpc-res': {
      if (msg.to !== TAB_ID) return;
      const entry = followerPending.get(msg.reqId);
      if (!entry) return;
      globalThis.clearTimeout(entry.timer);
      followerPending.delete(msg.reqId);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error));
      }
      break;
    }
  }
}

function getSyncChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(SYNC_CHANNEL);
    channel.addEventListener('message', (event: MessageEvent<unknown>) => {
      handleChannelMessage(event.data);
    });
  }
  return channel;
}

function startElection(): void {
  if (electionStarted) return;
  electionStarted = true;

  const bc = getSyncChannel();
  if (typeof navigator === 'undefined' || !navigator.locks || !bc) {
    role = 'leader';
    currentLeaderId = TAB_ID;
    notifyLeaderWaiters();
    return;
  }

  // Acquire exclusive Web Lock for the tab's lifetime; released automatically on tab close.
  void navigator.locks
    .request(LEADER_LOCK_NAME, { mode: 'exclusive' }, () => {
      role = 'leader';
      currentLeaderId = TAB_ID;
      notifyLeaderWaiters();
      bc.postMessage({ type: 'leader-ready', leaderId: TAB_ID } satisfies ChannelMessage);
      retryFollowerRequestsForNewLeader();
      return new Promise<void>(() => {
        // Hold lock until tab unloads so OPFS SAHPool handles stay exclusive.
      });
    })
    .catch(() => {
      role = 'leader';
      currentLeaderId = TAB_ID;
      notifyLeaderWaiters();
    });

  // Discover an already-active leader immediately if this tab is queued behind one.
  bc.postMessage({ type: 'leader-ping', from: TAB_ID } satisfies ChannelMessage);
}

async function waitForLeader(): Promise<void> {
  startElection();
  if (role !== 'pending') return;

  await new Promise<void>((resolve) => {
    const done = (): void => {
      leaderWaiters.delete(done);
      resolve();
    };
    leaderWaiters.add(done);
    getSyncChannel()?.postMessage({ type: 'leader-ping', from: TAB_ID } satisfies ChannelMessage);
  });
}

async function sendRequest<T>(payload: DbWorkerPayload): Promise<T> {
  await waitForLeader();

  if (role === 'leader') {
    const result = await sendToLocalWorker<T>(payload);
    if (isMutatingPayload(payload)) {
      broadcastDbChange();
    }
    return result;
  }

  const targetLeaderId = currentLeaderId;
  const bc = getSyncChannel();
  if (!targetLeaderId || !bc) {
    const result = await sendToLocalWorker<T>(payload);
    if (isMutatingPayload(payload)) {
      broadcastDbChange();
    }
    return result;
  }

  const reqId = `${TAB_ID}-${nextRpcId++}`;
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      const pendingEntry = followerPending.get(reqId);
      if (!pendingEntry) return;
      followerPending.delete(reqId);
      bc.postMessage({ type: 'leader-ping', from: TAB_ID } satisfies ChannelMessage);
      pendingEntry.reject(new Error('SQLite leader tab timed out.'));
    }, FOLLOWER_RPC_TIMEOUT_MS);

    followerPending.set(reqId, {
      payload,
      targetLeaderId,
      timer,
      resolve: (val) => resolve(val as T),
      reject,
    });
    try {
      bc.postMessage({
        type: 'rpc-req',
        reqId,
        from: TAB_ID,
        to: targetLeaderId,
        payload,
      } satisfies ChannelMessage);
    } catch (error: unknown) {
      globalThis.clearTimeout(timer);
      followerPending.delete(reqId);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export function initSqlite(): Promise<{ backend: StorageBackend }> {
  if (!initPromise) {
    initPromise = sendRequest<{ backend: StorageBackend }>({ type: 'init' }).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function dbQuery<T extends Record<string, unknown>>(
  sql: string,
  params?: readonly SqlParam[],
): Promise<T[]> {
  await initSqlite();
  return sendRequest<T[]>({ type: 'query', sql, params });
}

export async function dbExec(
  sql: string,
  params?: readonly SqlParam[],
): Promise<{ changes: number }> {
  await initSqlite();
  return sendRequest<{ changes: number }>({ type: 'exec', sql, params });
}

export async function exportSqliteBytes(): Promise<Uint8Array> {
  await initSqlite();
  return sendRequest<Uint8Array>({ type: 'export' });
}

export async function importSqliteBytes(bytes: Uint8Array): Promise<{ backend: StorageBackend }> {
  await initSqlite();
  return sendRequest<{ backend: StorageBackend }>({ type: 'import', bytes: new Uint8Array(bytes) });
}

export async function resetSqliteDatabase(): Promise<{ backend: StorageBackend }> {
  await initSqlite();
  return sendRequest<{ backend: StorageBackend }>({ type: 'reset' });
}

export function subscribeDbChanges(listener: () => void): () => void {
  getSyncChannel();
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}
