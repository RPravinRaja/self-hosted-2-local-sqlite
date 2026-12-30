import type { WorkspaceItem } from '$common/schemas';
import { dbExec, dbQuery } from '$shared/db/sqlite';

const DEFAULT_WORKSPACE_LIMIT = 200;

interface RawWorkspaceRow extends Record<string, unknown> {
  id: string;
  title: string;
  body: string;
  pinned: number;
  created_at: number;
  updated_at: number;
}

function mapRow(row: RawWorkspaceRow): WorkspaceItem {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listWorkspaceItems(
  search = '',
  limit = DEFAULT_WORKSPACE_LIMIT,
): Promise<WorkspaceItem[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  const trimmed = search.trim();
  if (!trimmed) {
    const rows = await dbQuery<RawWorkspaceRow>(
      `SELECT id, title, body, pinned, created_at, updated_at
       FROM workspace_items
       ORDER BY pinned DESC, updated_at DESC
       LIMIT ?`,
      [safeLimit],
    );
    return rows.map(mapRow);
  }

  const escaped = trimmed.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
  const pattern = `%${escaped}%`;
  const rows = await dbQuery<RawWorkspaceRow>(
    `SELECT id, title, body, pinned, created_at, updated_at
     FROM workspace_items
     WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\'
     ORDER BY pinned DESC, updated_at DESC
     LIMIT ?`,
    [pattern, pattern, safeLimit],
  );
  return rows.map(mapRow);
}

export async function insertWorkspaceItem(item: WorkspaceItem): Promise<void> {
  await dbExec(
    `INSERT INTO workspace_items (id, title, body, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [item.id, item.title, item.body, item.pinned ? 1 : 0, item.createdAt, item.updatedAt],
  );
}

export async function updateWorkspaceItemRow(
  id: string,
  patch: { title?: string; body?: string; pinned?: boolean; updatedAt: number },
): Promise<void> {
  const sets: string[] = ['updated_at = ?'];
  const params: Array<string | number> = [patch.updatedAt];

  if (patch.title !== undefined) {
    sets.push('title = ?');
    params.push(patch.title);
  }
  if (patch.body !== undefined) {
    sets.push('body = ?');
    params.push(patch.body);
  }
  if (patch.pinned !== undefined) {
    sets.push('pinned = ?');
    params.push(patch.pinned ? 1 : 0);
  }

  params.push(id);
  await dbExec(`UPDATE workspace_items SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function deleteWorkspaceItemRow(id: string): Promise<void> {
  await dbExec('DELETE FROM workspace_items WHERE id = ?', [id]);
}

export async function clearWorkspaceItemRows(): Promise<void> {
  await dbExec('DELETE FROM workspace_items');
}
