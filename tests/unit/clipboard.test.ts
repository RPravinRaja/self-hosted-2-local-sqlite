import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyToClipboard } from '$shared/ui/clipboard';
import { clearToasts, getToasts } from '$shared/ui/toast';

describe('clipboard helper', () => {
  beforeEach(() => {
    clearToasts();
  });

  afterEach(() => {
    clearToasts();
    vi.unstubAllGlobals();
  });

  it('writes text via navigator.clipboard and emits a success toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const ok = await copyToClipboard('hello world', { successMessage: 'Copied notes' });
    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello world');
    expect(getToasts().map((t) => t.message)).toEqual(['Copied notes']);
  });

  it('returns false and emits an error toast when clipboard API is unavailable', async () => {
    vi.stubGlobal('navigator', {});

    const ok = await copyToClipboard('hello');
    expect(ok).toBe(false);
    expect(getToasts()[0]?.tone).toBe('error');
  });
});
