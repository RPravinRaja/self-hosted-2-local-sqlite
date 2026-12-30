/**
 * Zero-dependency clipboard copy helper with automatic toast feedback.
 */

import { showToast } from './toast';

export interface CopyOptions {
  readonly successMessage?: string;
  readonly errorMessage?: string;
  readonly silent?: boolean;
}

/**
 * Copies plain UTF-8 text via the Async Clipboard API and surfaces a toast unless `silent` is set.
 * Returns `true` when the copy succeeded.
 */
export async function copyToClipboard(text: string, options: CopyOptions = {}): Promise<boolean> {
  const {
    successMessage = 'Copied to clipboard',
    errorMessage = 'Could not copy to clipboard',
    silent = false,
  } = options;

  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    if (!silent) showToast(errorMessage, { tone: 'error' });
    return false;
  }

  try {
    await navigator.clipboard.writeText(text);
    if (!silent) showToast(successMessage, { tone: 'success' });
    return true;
  } catch {
    if (!silent) showToast(errorMessage, { tone: 'error' });
    return false;
  }
}
