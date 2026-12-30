import { z } from 'zod';

export const WORKSPACE_TITLE_MAX = 160;
export const WORKSPACE_BODY_MAX = 200_000;

export const WorkspaceItemSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(WORKSPACE_TITLE_MAX),
  body: z.string().max(WORKSPACE_BODY_MAX),
  pinned: z.boolean(),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});

export type WorkspaceItem = z.infer<typeof WorkspaceItemSchema>;

export const CreateWorkspaceItemSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(WORKSPACE_TITLE_MAX),
  body: z.string().max(WORKSPACE_BODY_MAX).default(''),
  pinned: z.boolean().default(false),
});

export type CreateWorkspaceItemInput = z.infer<typeof CreateWorkspaceItemSchema>;

export const UpdateWorkspaceItemSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1, 'Title is required').max(WORKSPACE_TITLE_MAX).optional(),
  body: z.string().max(WORKSPACE_BODY_MAX).optional(),
  pinned: z.boolean().optional(),
});

export type UpdateWorkspaceItemInput = z.infer<typeof UpdateWorkspaceItemSchema>;

export const EncryptedEnvelopeSchema = z.object({
  version: z.literal(1),
  alg: z.literal('AES-GCM'),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000).max(2_000_000),
  salt: z.string().min(16),
  iv: z.string().min(12),
  ciphertext: z.string().min(1),
});

export type EncryptedEnvelope = z.infer<typeof EncryptedEnvelopeSchema>;
