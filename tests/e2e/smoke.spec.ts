import { expect, test } from '@playwright/test';

test('renders app heading and navigates to Workspace and Settings', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.locator('main').getByRole('link', { name: 'Open Workspace' }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByRole('heading', { name: 'Workspace', level: 1 })).toBeVisible();

  await page.goto('/');
  await page.locator('main').getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
});
