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

test('the Filter menu narrows by card type', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Filter' }).click();
  // "bug" is both a label and a type, so pick it inside the Types group.
  const types = page.getByRole('group', { name: 'Filter' }).getByRole('group', { name: 'Types' });
  await types.getByLabel('story').check();
  await expect(cards(page)).toHaveCount(3);
  await types.getByLabel('bug').check();
  await expect(cards(page)).toHaveCount(4);
  await expect(page.getByRole('button', { name: /^TB-12 / })).toBeVisible();
  expect(page.url()).toContain('type=story&type=bug');
  await expect(page.getByRole('button', { name: /Filter 2/ })).toBeVisible();
});

test('the search box finds cards by words in any order, and survives a reload', async ({ page }) => {
  await page.goto('./');
  const search = page.getByRole('searchbox', { name: 'Search cards' });
  await search.fill('sso safari');
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^TB-12 / })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '1 of 8 cards' })).toBeVisible();
  expect(page.url()).toContain('q=sso+safari');

  // Words in the description count too: only TB-15's description talks about focus order.
  await search.fill('FOCUS order');
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^TB-15 / })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Search cards' })).toHaveValue('FOCUS order');
  await expect(cards(page)).toHaveCount(1);

  await page.getByRole('searchbox', { name: 'Search cards' }).press('Escape');
  await expect(cards(page)).toHaveCount(8);
  expect(page.url()).not.toContain('?');
});

test('the search and the type group combine with the other groups', async ({ page }) => {
  await page.goto('./#/?type=task&member=RG');
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search cards' }).fill('node');
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: '0 of 8 cards' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filter' }).click();
  await expect(cards(page)).toHaveCount(8);
  await expect(page.getByRole('searchbox', { name: 'Search cards' })).toHaveValue('');
});

test('the search marks the matching words on the cards', async ({ page }) => {
  await page.goto('./#/?q=safari+sso');
  const card = page.getByRole('button', { name: /^TB-12 / });
  await expect(card.locator('mark')).toHaveText(['Safari', 'SSO']);
  // The accessible name stays the plain title.
  await expect(card).toHaveAccessibleName('TB-12 Login fails on Safari 17 after SSO redirect');

  // A word that is only in the description lights up the description icon instead.
  await page.getByRole('searchbox', { name: 'Search cards' }).fill('focus order');
  const keyboard = page.getByRole('button', { name: /^TB-15 / });
  await expect(keyboard.locator('mark')).toHaveCount(0);
  await expect(keyboard.locator('.icon.hit')).toHaveAttribute('title', 'The search matches the description');
});

test('/ jumps to the search box, but not while typing', async ({ page }) => {
  await page.goto('./');
  const search = page.getByRole('searchbox', { name: 'Search cards' });
  await expect(search).toHaveAttribute('aria-keyshortcuts', '/');
  await page.getByRole('button', { name: /^TB-12 / }).focus();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await page.keyboard.type('safari');
  await expect(search).toHaveValue('safari');
  await expect(cards(page)).toHaveCount(1);

  // Inside the card editor a slash is just a slash.
  await page.getByRole('button', { name: /^TB-12 / }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('/');
  await expect(search).not.toBeFocused();
  await expect(search).toHaveValue('safari');
});
