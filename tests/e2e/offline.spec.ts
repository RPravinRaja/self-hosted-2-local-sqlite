import { expect, test } from '@playwright/test';

test.describe('Offline local-first SQLite', () => {
  test('shows offline indicator and allows creating SQLite notes while offline', async ({
    context,
    page,
  }) => {
    await page.goto('/workspace');
    await expect(page.getByRole('heading', { name: 'Workspace', level: 1 })).toBeVisible();
    await expect(page.getByText('Initializing local SQLite database...')).toBeHidden();

    const offlineBadge = page.getByText('Offline', { exact: true });

    await context.setOffline(true);
    await expect(offlineBadge).toBeVisible();

    const offlineTitle = `Offline note ${Date.now()}`;
    await page.getByPlaceholder('Note title...').fill(offlineTitle);
    await page.getByPlaceholder('Write local notes here...').fill('Created with zero network');
    await page.getByRole('button', { name: 'Add Note' }).click();

    await expect(page.getByText(offlineTitle)).toBeVisible();

    await context.setOffline(false);
    await expect(offlineBadge).toBeHidden();
  });
});
