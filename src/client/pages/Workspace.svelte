<!--
  Workspace route (`/workspace`): local-first SQLite WASM (`opfs-sahpool`) notes
  manager with instant search, pin/unpin, copy, delete, and cross-tab sync.
-->
<script lang="ts">
  import { createWorkspaceStore } from '$client/features/workspace/workspace.state.svelte';
  import { WORKSPACE_BODY_MAX, WORKSPACE_TITLE_MAX } from '$common/schemas';
  import ConfirmDialog from '$shared/components/ConfirmDialog.svelte';
  import { copyToClipboard } from '$shared/ui/clipboard';
  import { showToast } from '$shared/ui/toast';

  const uid = $props.id();
  const store = createWorkspaceStore();

  let title = $state('');
  let body = $state('');
  let editingId = $state<string | null>(null);
  let clearConfirmOpen = $state(false);
  let deleteTargetId = $state<string | null>(null);

  $effect(() => store.bindSync());

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    if (editingId) {
      const ok = await store.update(editingId, { title: trimmedTitle, body });
      if (ok) {
        editingId = null;
        title = '';
        body = '';
        showToast('Note updated', { tone: 'success' });
      }
      return;
    }

    const created = await store.create({ title: trimmedTitle, body, pinned: false });
    if (created) {
      title = '';
      body = '';
      showToast('Note saved to SQLite', { tone: 'success' });
    }
  }

  function startEdit(item: { id: string; title: string; body: string }): void {
    editingId = item.id;
    title = item.title;
    body = item.body;
  }

  function cancelEdit(): void {
    editingId = null;
    title = '';
    body = '';
  }

  async function handleTogglePin(id: string, pinned: boolean): Promise<void> {
    await store.update(id, { pinned: !pinned });
  }

  async function handleCopy(text: string): Promise<void> {
    if (!text) return;
    await copyToClipboard(text, { successMessage: 'Note copied to clipboard' });
  }

  async function executeDelete(): Promise<void> {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    deleteTargetId = null;
    if (editingId === id) cancelEdit();
    const ok = await store.remove(id);
    if (ok) showToast('Note deleted', { tone: 'success' });
  }

  async function executeClearAll(): Promise<void> {
    clearConfirmOpen = false;
    cancelEdit();
    const ok = await store.clearAll();
    if (ok) showToast('All workspace notes cleared', { tone: 'success' });
  }
</script>

<section class="w-full max-w-3xl space-y-5 text-left">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div class="space-y-1">
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-ink">Workspace</h1>
        <span
          class="rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted"
        >
          {store.backend === 'opfs-sahpool' ? 'OPFS SQLite' : 'Memory SQLite'}
        </span>
      </div>
      <p class="text-sm text-ink-muted">
        Local-first relational notes persisted in SQLite WASM on this device.
      </p>
    </div>

    {#if store.items.length > 0}
      <button
        type="button"
        data-print-hide
        onclick={() => {
          clearConfirmOpen = true;
        }}
        class="rounded-md border border-danger/30 bg-danger-soft px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger/20"
      >
        Clear All
      </button>
    {/if}
  </header>

  {#if !store.loading && store.backend === 'memory'}
    <p
      role="status"
      class="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-medium text-warning"
    >
      OPFS storage is unavailable in this session. Notes are stored in memory only — export a
      backup in Settings before closing this tab.
    </p>
  {/if}

  {#if store.error}
    <p
      role="alert"
      class="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
    >
      {store.error}
    </p>
  {/if}

  <form
    onsubmit={handleSubmit}
    data-print-hide
    class="space-y-3 rounded-xl border border-border bg-surface p-4"
  >
    <div class="space-y-1.5">
      <label for="{uid}-title" class="sr-only">Note title</label>
      <input
        id="{uid}-title"
        type="text"
        bind:value={title}
        maxlength={WORKSPACE_TITLE_MAX}
        placeholder="Note title..."
        required
        class="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium text-ink placeholder:text-ink-muted"
      />
    </div>

    <div class="space-y-1.5">
      <label for="{uid}-body" class="sr-only">Note content</label>
      <textarea
        id="{uid}-body"
        bind:value={body}
        maxlength={WORKSPACE_BODY_MAX}
        rows={4}
        placeholder="Write local notes here..."
        class="w-full resize-y rounded-lg border border-border bg-canvas p-3 text-sm text-ink placeholder:text-ink-muted"
      ></textarea>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="font-mono text-xs text-ink-muted">
        {body.length.toLocaleString()} / {WORKSPACE_BODY_MAX.toLocaleString()}
      </span>

      <div class="flex items-center gap-2">
        {#if editingId}
          <button
            type="button"
            onclick={cancelEdit}
            class="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
          >
            Cancel
          </button>
        {/if}

        <button
          type="submit"
          class="rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-ink transition-opacity hover:opacity-90"
        >
          {editingId ? 'Save Changes' : 'Add Note'}
        </button>
      </div>
    </div>
  </form>

  <div data-print-hide class="relative">
    <label for="{uid}-search" class="sr-only">Search notes</label>
    <input
      id="{uid}-search"
      type="search"
      value={store.search}
      oninput={(e) => {
        store.setSearch(e.currentTarget.value);
      }}
      placeholder="Search SQLite notes..."
      class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
    />
  </div>

  {#if store.loading}
    <p class="py-8 text-center text-sm text-ink-muted">Initializing local SQLite database...</p>
  {:else if store.items.length === 0}
    <p class="rounded-xl border border-dashed border-border py-10 text-center text-sm text-ink-muted">
      {store.search ? 'No matching notes found.' : 'No notes yet. Add your first note above.'}
    </p>
  {:else}
    <ul class="space-y-3">
      {#each store.items as item (item.id)}
        <li class="space-y-2 rounded-xl border border-border bg-surface p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <h2 class="truncate text-sm font-semibold text-ink">
                {#if item.pinned}
                  <span class="mr-1.5 text-accent" aria-hidden="true">★</span>
                  <span class="sr-only">Pinned: </span>
                {/if}
                {item.title}
              </h2>
              <p class="text-[11px] text-ink-muted">
                Updated {new Date(item.updatedAt).toLocaleString()}
              </p>
            </div>

            <div data-print-hide class="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onclick={() => {
                  void handleTogglePin(item.id, item.pinned);
                }}
                class="rounded-md border border-border bg-canvas px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
              >
                {item.pinned ? 'Unpin' : 'Pin'}
              </button>

              <button
                type="button"
                onclick={() => startEdit(item)}
                class="rounded-md border border-border bg-canvas px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
              >
                Edit
              </button>

              <button
                type="button"
                onclick={() => {
                  void handleCopy(item.body || item.title);
                }}
                aria-label="Copy note"
                class="rounded-md border border-border bg-canvas px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
              >
                Copy
              </button>

              <button
                type="button"
                onclick={() => {
                  deleteTargetId = item.id;
                }}
                class="rounded-md border border-danger/30 bg-danger-soft px-2 py-1 text-xs font-medium text-danger transition-colors hover:bg-danger/20"
              >
                Delete
              </button>
            </div>
          </div>

          {#if item.body}
            <p class="whitespace-pre-wrap wrap-break-word text-sm text-ink-muted">{item.body}</p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  <ConfirmDialog
    open={deleteTargetId !== null}
    title="Delete this note?"
    message="This permanently removes the note from your local SQLite database."
    confirmLabel="Delete"
    destructive={true}
    onCancel={() => {
      deleteTargetId = null;
    }}
    onConfirm={() => {
      void executeDelete();
    }}
  />

  <ConfirmDialog
    open={clearConfirmOpen}
    title="Clear all workspace notes?"
    message="This permanently removes every note stored in your local SQLite database."
    confirmLabel="Clear All"
    destructive={true}
    onCancel={() => {
      clearConfirmOpen = false;
    }}
    onConfirm={() => {
      void executeClearAll();
    }}
  />
</section>
