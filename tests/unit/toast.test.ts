import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearToasts, dismissToast, getToasts, showToast } from '$shared/ui/toast';

describe('toast store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearToasts();
  });

  afterEach(() => {
    clearToasts();
    vi.useRealTimers();
  });

  it('auto-dismisses after durationMs and keeps persistent toasts when durationMs is 0', () => {
    showToast('Saved', { durationMs: 2000 });
    showToast('Update available', { id: 'pwa', durationMs: 0 });
    expect(getToasts()).toHaveLength(2);

    vi.advanceTimersByTime(2000);
    expect(getToasts().map((item) => item.id)).toEqual(['pwa']);
  });

  it('caps visible toasts at 3 and supports manual dismiss', () => {
    const id1 = showToast('One', { durationMs: 0 });
    showToast('Two', { durationMs: 0 });
    showToast('Three', { durationMs: 0 });
    const id4 = showToast('Four', { durationMs: 0 });

    expect(getToasts().map((item) => item.message)).toEqual(['Two', 'Three', 'Four']);
    dismissToast(id1);
    dismissToast(id4);
    expect(getToasts().map((item) => item.message)).toEqual(['Two', 'Three']);
  });
});
