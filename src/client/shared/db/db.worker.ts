/// <reference lib="webworker" />

import sqlite3InitModule, {
  type Database,
  type Sqlite3Static,
  type SqlValue,
} from '@sqlite.org/sqlite-wasm';

export type StorageBackend = 'opfs-sahpool' | 'memory';

export type DbWorkerPayload =
  | { readonly type: 'init' }
  | {
      readonly type: 'exec';
      readonly sql: string;
      readonly params?: ReadonlyArray<SqlValue>;
    }
  | {
      readonly type: 'query';
      readonly sql: string;
      readonly params?: ReadonlyArray<SqlValue>;
    }
  | { readonly type: 'export' }
  | { readonly type: 'import'; readonly bytes: Uint8Array }
  | { readonly type: 'reset' };

export type DbWorkerRequest = DbWorkerPayload & { readonly id: number };

export type DbWorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly result: unknown;
    }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };

const DB_FILENAME = '/app-local.sqlite3';
const MIN_SQLITE_BYTES = 100;

const MIGRATION_SQL = `
  PRAGMA foreign_keys = ON;
  PRAGMA synchronous = NORMAL;

  CREATE TABLE IF NOT EXISTS workspace_items (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_workspace_items_updated
    ON workspace_items (pinned, updated_at);

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
`;

let sqlite3: Sqlite3Static | null = null;
let db: Database | null = null;
let backend: StorageBackend = 'memory';
type OpfsPoolUtil = Awaited<ReturnType<Sqlite3Static['installOpfsSAHPoolVfs']>>;
let poolUtil: OpfsPoolUtil | null = null;

// Serialize all worker commands sequentially so async init/import/reset never interleave.
let queue: Promise<void> = Promise.resolve();

async function ensureDb(): Promise<{ backend: StorageBackend }> {
  if (db) return { backend };

  if (!sqlite3) {
    sqlite3 = await sqlite3InitModule();
  }

  try {
    const installed = await sqlite3.installOpfsSAHPoolVfs({
      clearOnInit: false,
      initialCapacity: 6,
      directory: '.app-sqlite-sahpool',
    });
    poolUtil = installed;
    db = new installed.OpfsSAHPoolDb(DB_FILENAME);
    backend = 'opfs-sahpool';
  } catch {
    // Fallback to in-memory SQLite when OPFS is unavailable (e.g. private browsing).
    poolUtil = null;
    db = new sqlite3.oo1.DB(':memory:', 'ct');
    backend = 'memory';
  }

  db.exec(MIGRATION_SQL);
  return { backend };
}

function runQuery(sql: string, params?: ReadonlyArray<SqlValue>): Record<string, SqlValue>[] {
  if (!db) throw new Error('Database is not initialized.');
  const rows: Record<string, SqlValue>[] = [];
  db.exec({
    sql,
    bind: params ? [...params] : undefined,
    rowMode: 'object',
    resultRows: rows,
  });
  return rows;
}

function runExec(sql: string, params?: ReadonlyArray<SqlValue>): { changes: number } {
  if (!db) throw new Error('Database is not initialized.');
  db.exec({
    sql,
    bind: params ? [...params] : undefined,
  });
  return { changes: db.changes() };
}

function exportBytes(): Uint8Array {
  if (!sqlite3 || !db) throw new Error('Database is not initialized.');
  return sqlite3.capi.sqlite3_js_db_export(db);
}

function validateSqliteBytes(engine: Sqlite3Static, bytes: Uint8Array): void {
  if (bytes.byteLength < MIN_SQLITE_BYTES) {
    throw new Error('Invalid SQLite database file.');
  }

  const magic = new TextDecoder().decode(bytes.subarray(0, 16));
  if (magic !== 'SQLite format 3\0') {
    throw new Error('Invalid SQLite database file.');
  }

  const tempDb = new engine.oo1.DB(':memory:', 'ct');
  let pMem: ReturnType<Sqlite3Static['wasm']['allocFromTypedArray']> | undefined;

  try {
    if (tempDb.pointer === undefined) {
      throw new Error('Database pointer is unavailable.');
    }

    pMem = engine.wasm.allocFromTypedArray(bytes);
    const rc = engine.capi.sqlite3_deserialize(
      tempDb.pointer,
      'main',
      pMem,
      bytes.byteLength,
      bytes.byteLength,
      engine.capi.SQLITE_DESERIALIZE_FREEONCLOSE | engine.capi.SQLITE_DESERIALIZE_RESIZEABLE,
    );
    if (rc !== 0) {
      engine.wasm.dealloc(pMem);
      pMem = undefined;
      tempDb.checkRc(rc);
    }
    // Ownership transferred to SQLite (freed automatically when tempDb closes).
    pMem = undefined;

    const checkRows: Record<string, SqlValue>[] = [];
    tempDb.exec({
      sql: 'PRAGMA quick_check;',
      rowMode: 'object',
      resultRows: checkRows,
    });
    const firstRow = checkRows[0];
    const integrity = firstRow ? Object.values(firstRow)[0] : null;
    if (integrity !== 'ok') {
      throw new Error('SQLite database failed integrity check.');
    }

    // Verify migrations and expected schema work in memory BEFORE overwriting OPFS.
    tempDb.exec(MIGRATION_SQL);
    tempDb.exec(
      'SELECT id, title, body, pinned, created_at, updated_at FROM workspace_items LIMIT 1;',
    );
  } finally {
    if (pMem !== undefined) {
      engine.wasm.dealloc(pMem);
    }
    tempDb.close();
  }
}

async function importBytes(bytes: Uint8Array): Promise<{ backend: StorageBackend }> {
  if (!sqlite3 || !db) await ensureDb();
  if (!sqlite3 || !db) throw new Error('Database is not initialized.');

  validateSqliteBytes(sqlite3, bytes);

  if (poolUtil) {
    db.close();
    db = null;
    try {
      await poolUtil.importDb(DB_FILENAME, bytes);
      db = new poolUtil.OpfsSAHPoolDb(DB_FILENAME);
      db.exec(MIGRATION_SQL);
      return { backend };
    } catch (error) {
      if (!db) {
        db = new poolUtil.OpfsSAHPoolDb(DB_FILENAME);
        db.exec(MIGRATION_SQL);
      }
      throw error;
    }
  }

  // In-memory fallback: deserialize into a fresh DB before swapping references.
  const nextDb = new sqlite3.oo1.DB(':memory:', 'ct');
  let pMem: ReturnType<Sqlite3Static['wasm']['allocFromTypedArray']> | undefined;

  try {
    if (nextDb.pointer === undefined) {
      throw new Error('Database pointer is unavailable.');
    }

    pMem = sqlite3.wasm.allocFromTypedArray(bytes);
    const rc = sqlite3.capi.sqlite3_deserialize(
      nextDb.pointer,
      'main',
      pMem,
      bytes.byteLength,
      bytes.byteLength,
      sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
    );
    if (rc !== 0) {
      sqlite3.wasm.dealloc(pMem);
      pMem = undefined;
      nextDb.checkRc(rc);
    }
    pMem = undefined;

    nextDb.exec(MIGRATION_SQL);
    db.close();
    db = nextDb;
    return { backend };
  } catch (error) {
    if (pMem !== undefined) {
      sqlite3.wasm.dealloc(pMem);
    }
    nextDb.close();
    throw error;
  }
}

async function resetDatabase(): Promise<{ backend: StorageBackend }> {
  if (db) {
    db.close();
    db = null;
  }

  if (poolUtil) {
    await poolUtil.wipeFiles();
    db = new poolUtil.OpfsSAHPoolDb(DB_FILENAME);
    backend = 'opfs-sahpool';
  } else if (sqlite3) {
    db = new sqlite3.oo1.DB(':memory:', 'ct');
    backend = 'memory';
  } else {
    return ensureDb();
  }

  db.exec(MIGRATION_SQL);
  return { backend };
}

self.addEventListener('message', (event: MessageEvent<DbWorkerRequest>) => {
  const req = event.data;

  queue = queue.then(async () => {
    try {
      let result: unknown;
      let transfer: Transferable[] = [];

      switch (req.type) {
        case 'init':
          result = await ensureDb();
          break;
        case 'query':
          await ensureDb();
          result = runQuery(req.sql, req.params);
          break;
        case 'exec':
          await ensureDb();
          result = runExec(req.sql, req.params);
          break;
        case 'export': {
          await ensureDb();
          const bytes = exportBytes();
          result = bytes;
          transfer = [bytes.buffer];
          break;
        }
        case 'import':
          result = await importBytes(req.bytes);
          break;
        case 'reset':
          result = await resetDatabase();
          break;
      }

      const response: DbWorkerResponse = { id: req.id, ok: true, result };
      self.postMessage(response, transfer);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const response: DbWorkerResponse = { id: req.id, ok: false, error: message };
      self.postMessage(response);
    }
  });
});
