import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const list = (page: Page, title: string) => page.locator('.list', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}\\b`) }) });
const cards = (page: Page) => page.locator('.list .card');

test('the team avatars filter the board, and the filter is a link', async ({ page }) => {
  await page.goto('./');
  await expect(cards(page)).toHaveCount(8);
  await page.getByRole('button', { name: 'Show cards for Ana' }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByRole('status').filter({ hasText: '2 of 8 cards' })).toBeVisible();
  await expect(list(page, 'To do').locator('.count')).toHaveText('1/4');
  expect(page.url()).toContain('#/?member=AN');

  await page.reload();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Show cards for Ana' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Clear filter' }).click();
  await expect(cards(page)).toHaveCount(8);
  expect(page.url()).not.toContain('?');
});

test('labels and members combine in the Filter menu', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Filter' }).click();
  const menu = page.getByRole('group', { name: 'Filter' });
  await menu.getByLabel('ux').check();
  await expect(cards(page)).toHaveCount(4);
  await menu.getByLabel('Rodrigo').check();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^TB-11 / })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Filter 2/ })).toBeVisible();
});

test('a card dropped under a filter lands next to the cards on screen and stays there', async ({ page }) => {
  await page.goto('./#/?label=backend');
  // To do shows TB-7 and TB-16 (TB-14 and TB-17 are hidden). Move TB-3 from Done to the top of To do.
  const card = page.getByRole('button', { name: /^TB-3 / });
  await card.focus();
  await page.keyboard.press('Space');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  await expect(list(page, 'To do').locator('.card').first()).toHaveAccessibleName(/^TB-3 /);

  await page.getByRole('button', { name: 'Clear filter' }).click();
  const order = await list(page, 'To do').locator('.card .ref').allTextContents();
  expect(order).toEqual(['TB-3', 'TB-7', 'TB-14', 'TB-16', 'TB-17']);
});
