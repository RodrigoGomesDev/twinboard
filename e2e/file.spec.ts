import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

const card = (page: Page, ref: string) => page.getByRole('button', { name: new RegExp(`^${ref} `) });
const list = (page: Page, title: string) => page.locator('.list', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}\\b`) }) });
const boardOf = (page: Page) => page.locator('.list .card').evaluateAll((cards) => cards.map((c) => c.getAttribute('aria-label')));
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Same board, on every screen' });

/** A browser of its own: separate storage, like another computer. */
async function device(browser: Browser) {
  const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
  await page.goto(test.info().project.use.baseURL!);
  await expect(page.locator('.list .card')).toHaveCount(8);
  return page;
}

async function addCard(page: Page, column: string, title: string) {
  await list(page, column).getByRole('button', { name: 'Add a card' }).click();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible();
}

async function save(page: Page) {
  await page.getByRole('button', { name: 'Open on your phone' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), dialog(page).getByRole('button', { name: 'Save as a file' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^release-2-4-\d{4}-\d{2}-\d{2}\.twinboard$/);
  await page.keyboard.press('Escape');
  return download.path();
}

async function merge(page: Page, file: string) {
  await page.getByRole('button', { name: 'Open on your phone' }).click();
  await dialog(page).getByTestId('board-file').setInputFiles(file);
}

test('two browsers with no server converge by passing a file each way', async ({ browser }) => {
  const laptop = await device(browser);
  await addCard(laptop, 'To do', 'Written on the laptop');

  // The other browser has its own starter board, so the file opens beside it and leaves it alone.
  const desk = await device(browser);
  await merge(desk, await save(laptop));
  await expect(dialog(desk).getByRole('status')).toContainText('This file is a different board');
  await dialog(desk).getByRole('button', { name: 'Open it as its own board' }).click();
  await expect(desk.getByRole('button', { name: /Written on the laptop/ })).toBeVisible();
  expect(desk.url()).toContain('#/b/f-');
  expect(await boardOf(desk)).toEqual(await boardOf(laptop));

  await addCard(desk, 'Doing', 'Written at the desk');
  await addCard(laptop, 'Done', 'Added meanwhile');
  const fromDesk = await save(desk);
  await merge(laptop, fromDesk);
  await expect(dialog(laptop).getByRole('status')).toHaveText(/changes? merged from the file\./);
  await laptop.keyboard.press('Escape');
  await merge(desk, await save(laptop));
  await expect(dialog(desk).getByRole('status')).toHaveText(/changes? merged from the file\./);
  await desk.keyboard.press('Escape');

  await expect(card(desk, 'TB-3')).toBeVisible();
  expect(await boardOf(desk)).toEqual(await boardOf(laptop));
  expect(await boardOf(desk)).toHaveLength(11);

  // The same file again changes nothing, and the merge is on disk.
  await merge(laptop, fromDesk);
  await expect(dialog(laptop).getByRole('status')).toHaveText('Nothing new in this file.');
  await laptop.reload();
  await expect(laptop.locator('.list .card')).toHaveCount(11);
  // The opened board has a way back from the home board.
  await desk.goto(test.info().project.use.baseURL!);
  await desk.getByRole('link', { name: 'Board from file' }).click();
  await expect(desk.locator('.list .card')).toHaveCount(11);
});

test('a file that is not a board is refused', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Open on your phone' }).click();
  await dialog(page)
    .getByTestId('board-file')
    .setInputFiles({ name: 'notes.twinboard', mimeType: 'text/plain', buffer: Buffer.from('not a board') });
  await expect(dialog(page).getByRole('status')).toHaveText('This is not a twinboard file.');
  await page.keyboard.press('Escape');
  await expect(page.locator('.list .card')).toHaveCount(8);
});
