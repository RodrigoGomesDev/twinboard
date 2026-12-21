import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Each test gets a fresh browser context, so a fresh IndexedDB with the starter board.

const list = (page: Page, title: string) => page.locator('.list', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}\\b`) }) });

const saved = async (page: Page) => Number((await page.locator('.saved').textContent())?.match(/\d+/)?.[0]);

/**
 * Waits until the edits are on disk (the "N changes saved" count only moves after the IndexedDB write completes),
 * then reloads and checks the board came back as it was left.
 */
async function afterReload(page: Page, savedBefore: number, edits: number, check: () => Promise<void>) {
  await expect(page.locator('.saved')).toHaveText(`${savedBefore + edits} changes saved in this browser`);
  await page.reload();
  await check();
}

test('the starter board opens with its four lists', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Release 2.4' })).toBeVisible();
  await expect(page.locator('.list-title')).toHaveCount(4);
  await expect(list(page, 'Review').getByRole('button', { name: /^TB-12 / })).toBeVisible();
});

test('a new card survives a reload', async ({ page }) => {
  await page.goto('./');
  const before = await saved(page);
  await list(page, 'To do').getByRole('button', { name: '+ Add a card' }).click();
  await page.getByLabel('New card title').fill('Ship the e2e suite');
  await page.getByLabel('New card title').press('Enter');
  await page.getByLabel('New card title').press('Escape');
  await expect(list(page, 'To do').getByRole('button', { name: /Ship the e2e suite/ })).toBeVisible();
  await afterReload(page, before, 1, () => expect(list(page, 'To do').getByRole('button', { name: /Ship the e2e suite/ })).toBeVisible());
});

test('a card moved with the keyboard only stays where it was dropped', async ({ page }) => {
  await page.goto('./');
  const card = page.getByRole('button', { name: /^TB-7 / });
  const before = await saved(page);
  await card.focus();
  await expect(card).toBeFocused();
  await page.keyboard.press('Space');
  await expect(card).toHaveClass(/grabbed/);
  await page.keyboard.press('ArrowRight');
  await expect(list(page, 'Doing').getByRole('button', { name: /^TB-7 / })).toHaveClass(/grabbed/);
  await page.keyboard.press('Space');
  await expect(list(page, 'Doing').getByRole('button', { name: /^TB-7 / })).toBeVisible();
  await expect(list(page, 'To do').getByRole('button', { name: /^TB-7 / })).toHaveCount(0);
  await afterReload(page, before, 1, () => expect(list(page, 'Doing').getByRole('button', { name: /^TB-7 / })).toBeVisible());
});

test('renaming a card in its dialog is saved', async ({ page }) => {
  await page.goto('./');
  const before = await saved(page);
  await page.getByRole('button', { name: /^TB-12 / }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Login fails on Safari 18');
  await dialog.getByLabel('Title').press('Enter');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'TB-12 Login fails on Safari 18' })).toBeVisible();
  await afterReload(page, before, 1, () => expect(page.getByRole('button', { name: 'TB-12 Login fails on Safari 18' })).toBeVisible());
});
