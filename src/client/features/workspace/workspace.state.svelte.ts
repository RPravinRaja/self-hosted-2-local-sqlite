import type { CreateWorkspaceItemInput, WorkspaceItem } from '$common/schemas';
import { initSqlite, type StorageBackend, subscribeDbChanges } from '$shared/db/sqlite';
import {
  clearAllWorkspaceItems,
  createWorkspaceItem,
  deleteWorkspaceItem,
  getWorkspaceItems,
  updateWorkspaceItem,
} from './workspace.service';

const SEARCH_DEBOUNCE_MS = 150;

export function createWorkspaceStore() {
  let items = $state<WorkspaceItem[]>([]);
  let search = $state('');
  let loading = $state(true);
  let error = $state<string | null>(null);
  let backend = $state<StorageBackend>('memory');

  let refreshSeq = 0;
  let syncBound = false;
  let searchTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    try {
      error = null;
      const info = await initSqlite();
      const nextItems = await getWorkspaceItems(search);
      if (seq !== refreshSeq) return;
      backend = info.backend;
      items = nextItems;
    } catch (err: unknown) {
      if (seq !== refreshSeq) return;
      error = err instanceof Error ? err.message : 'Failed to load workspace items.';
    } finally {
      if (seq === refreshSeq) {
        loading = false;
      }
    }
  }

  function bindSync(): () => void {
    syncBound = true;
    void refresh();
    const unsubscribe = subscribeDbChanges(() => {
      void refresh();
    });
    return () => {
      syncBound = false;
      if (searchTimer !== null) {
        globalThis.clearTimeout(searchTimer);
        searchTimer = null;
      }
      unsubscribe();
    };
  }

  function setSearch(next: string): void {
    search = next;
    if (searchTimer !== null) {
      globalThis.clearTimeout(searchTimer);
    }
    searchTimer = globalThis.setTimeout(() => {
      searchTimer = null;
      void refresh();
    }, SEARCH_DEBOUNCE_MS);
  }

  async function create(input: CreateWorkspaceItemInput): Promise<WorkspaceItem | null> {
    try {
      error = null;
      const created = await createWorkspaceItem(input);
      if (!syncBound) await refresh();
      return created;
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : 'Could not create note.';
      return null;
    }
  }

  async function update(
    id: string,
    patch: { title?: string; body?: string; pinned?: boolean },
  ): Promise<boolean> {
    try {
      error = null;
      await updateWorkspaceItem({ id, ...patch });
      if (!syncBound) await refresh();
      return true;
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : 'Could not update note.';
      return false;
    }
  }

  async function remove(id: string): Promise<boolean> {
    try {
      error = null;
      await deleteWorkspaceItem(id);
      if (!syncBound) await refresh();
      return true;
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : 'Could not delete note.';
      return false;
    }
  }

  async function clearAll(): Promise<boolean> {
    try {
      error = null;
      await clearAllWorkspaceItems();
      if (!syncBound) await refresh();
      return true;
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : 'Could not clear notes.';
      return false;
    }
  }

  return {
    get items() {
      return items;
    },
    get search() {
      return search;
    },
    get loading() {
      return loading;
    },
    get error() {
      return error;
    },
    get backend() {
      return backend;
    },
    bindSync,
    refresh,
    setSearch,
    create,
    update,
    remove,
    clearAll,
  };
}
