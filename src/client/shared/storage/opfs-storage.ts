import { EncryptedEnvelopeSchema } from '$common/schemas';
import { exportSqliteBytes, importSqliteBytes, resetSqliteDatabase } from '../db/sqlite';
import { decryptPayload, encryptPayload } from './crypto';

export interface StorageQuotaInfo {
  readonly usageBytes: number;
  readonly quotaBytes: number;
  readonly persisted: boolean;
}

const MAX_IMPORT_BYTES = 50 * 1024 * 1024; // 50 MB safety cap for local SQLite imports
const MAX_ENCRYPTED_IMPORT_BYTES = 70 * 1024 * 1024; // Accounts for ~33% base64 + JSON envelope overhead

export async function getStorageQuota(): Promise<StorageQuotaInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { usageBytes: 0, quotaBytes: 0, persisted: false };
  }

  try {
    const [estimate, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted?.() ?? Promise.resolve(false),
    ]);
    return {
      usageBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? 0,
      persisted,
    };
  } catch {
    return { usageBytes: 0, quotaBytes: 0, persisted: false };
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

function triggerDownload(blob: Blob, filename: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  } finally {
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function downloadSqliteBackup(
  filenamePrefix = 'local-sqlite-backup',
): Promise<boolean> {
  const bytes = await exportSqliteBytes();
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/x-sqlite3' });
  return triggerDownload(blob, `${filenamePrefix}-${stamp}.sqlite`);
}

export async function downloadEncryptedSqliteBackup(
  passphrase: string,
  filenamePrefix = 'local-sqlite-encrypted',
): Promise<boolean> {
  const bytes = await exportSqliteBytes();
  const envelope = await encryptPayload(bytes, passphrase);
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([`${JSON.stringify(envelope, null, 2)}\n`], {
    type: 'application/json',
  });
  return triggerDownload(blob, `${filenamePrefix}-${stamp}.enc.json`);
}

export async function importSqliteFile(file: File): Promise<void> {
  if (file.size === 0) {
    throw new Error('Selected database file is empty.');
  }
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error('Database file exceeds the 50 MB safety limit.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  await importSqliteBytes(bytes);
}

export async function importEncryptedSqliteFile(file: File, passphrase: string): Promise<void> {
  if (file.size === 0) {
    throw new Error('Selected encrypted backup is empty.');
  }
  if (file.size > MAX_ENCRYPTED_IMPORT_BYTES) {
    throw new Error('Encrypted backup exceeds the 70 MB safety limit.');
  }

  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  const parsed = EncryptedEnvelopeSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Selected file is not a valid encrypted backup.');
  }

  const bytes = await decryptPayload(parsed.data, passphrase);
  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new Error('Decrypted database exceeds the 50 MB safety limit.');
  }
  await importSqliteBytes(bytes);
}

export async function clearSqliteDatabase(): Promise<void> {
  await resetSqliteDatabase();
}
