import { describe, expect, it } from 'vitest';
import {
  CreateWorkspaceItemSchema,
  EncryptedEnvelopeSchema,
  UpdateWorkspaceItemSchema,
  WORKSPACE_TITLE_MAX,
} from '$common/schemas';

describe('shared Zod schemas', () => {
  it('validates and trims CreateWorkspaceItemSchema inputs', () => {
    const parsed = CreateWorkspaceItemSchema.parse({ title: '  My Note  ' });
    expect(parsed).toEqual({ title: 'My Note', body: '', pinned: false });

    expect(() => CreateWorkspaceItemSchema.parse({ title: '   ' })).toThrow();
    expect(() =>
      CreateWorkspaceItemSchema.parse({ title: 'a'.repeat(WORKSPACE_TITLE_MAX + 1) }),
    ).toThrow();
  });

  it('validates partial UpdateWorkspaceItemSchema patches', () => {
    const parsed = UpdateWorkspaceItemSchema.parse({ id: 'abc-123', pinned: true });
    expect(parsed).toEqual({ id: 'abc-123', pinned: true });
    expect(() => UpdateWorkspaceItemSchema.parse({ id: '' })).toThrow();
  });

  it('validates EncryptedEnvelopeSchema constraints', () => {
    const valid = EncryptedEnvelopeSchema.safeParse({
      version: 1,
      alg: 'AES-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: 600_000,
      salt: '1234567890123456',
      iv: '123456789012',
      ciphertext: 'YWJj',
    });
    expect(valid.success).toBe(true);

    const lowIter = EncryptedEnvelopeSchema.safeParse({
      version: 1,
      alg: 'AES-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: 1000,
      salt: '1234567890123456',
      iv: '123456789012',
      ciphertext: 'YWJj',
    });
    expect(lowIter.success).toBe(false);
  });
});
