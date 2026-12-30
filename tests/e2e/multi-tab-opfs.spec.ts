import { expect, test } from '@playwright/test';

test.describe('Multi-tab OPFS SQLite sync', () => {
  test('note created in one tab appears in a second tab and persists across reload', async ({
    context,
  }) => {
    const tab1 = await context.newPage();
    const tab2 = await context.newPage();

    await tab1.goto('/workspace');
    await tab2.goto('/workspace');

    await expect(tab1.getByRole('heading', { name: 'Workspace', level: 1 })).toBeVisible();
    await expect(tab2.getByRole('heading', { name: 'Workspace', level: 1 })).toBeVisible();

    const title = `Multi-tab note ${Date.now()}`;
    await tab1.getByPlaceholder('Note title...').fill(title);
    await tab1.getByPlaceholder('Write local notes here...').fill('Synced via BroadcastChannel');
    await tab1.getByRole('button', { name: 'Add Note' }).click();

    await expect(tab1.getByText(title)).toBeVisible();
    await expect(tab2.getByText(title)).toBeVisible({ timeout: 5000 });

    await tab2.reload();
    await expect(tab2.getByText(title)).toBeVisible();
  });
});
