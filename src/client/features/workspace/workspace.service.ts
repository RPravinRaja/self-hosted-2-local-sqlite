import {
  type CreateWorkspaceItemInput,
  CreateWorkspaceItemSchema,
  type UpdateWorkspaceItemInput,
  UpdateWorkspaceItemSchema,
  type WorkspaceItem,
} from '$common/schemas';
import {
  clearWorkspaceItemRows,
  deleteWorkspaceItemRow,
  insertWorkspaceItem,
  listWorkspaceItems,
  updateWorkspaceItemRow,
} from './workspace.repo';

export async function getWorkspaceItems(search = ''): Promise<WorkspaceItem[]> {
  return listWorkspaceItems(search);
}

export async function createWorkspaceItem(input: CreateWorkspaceItemInput): Promise<WorkspaceItem> {
  const parsed = CreateWorkspaceItemSchema.parse(input);
  const now = Date.now();
  const item: WorkspaceItem = {
    id: crypto.randomUUID(),
    title: parsed.title,
    body: parsed.body,
    pinned: parsed.pinned,
    createdAt: now,
    updatedAt: now,
  };
  await insertWorkspaceItem(item);
  return item;
}

export async function updateWorkspaceItem(input: UpdateWorkspaceItemInput): Promise<void> {
  const parsed = UpdateWorkspaceItemSchema.parse(input);
  await updateWorkspaceItemRow(parsed.id, {
    title: parsed.title,
    body: parsed.body,
    pinned: parsed.pinned,
    updatedAt: Date.now(),
  });
}

export async function deleteWorkspaceItem(id: string): Promise<void> {
  await deleteWorkspaceItemRow(id);
}

export async function clearAllWorkspaceItems(): Promise<void> {
  await clearWorkspaceItemRows();
}
