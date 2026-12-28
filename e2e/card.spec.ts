import { expect, test, type Page } from '@playwright/test';

// The dialog saves a field when it loses focus, and a dialog that is being removed never fires that blur.

const card = (page: Page) => page.getByRole('button', { name: /^TB-7 / });
const dialog = (page: Page) => page.getByRole('dialog');

async function typeInCard(page: Page) {
  await page.goto('./');
  await card(page).click();
  await dialog(page).getByLabel('Title', { exact: true }).fill('Typed title');
  await dialog(page).getByLabel('Description').fill('Typed description');
}

async function expectKept(page: Page) {
  await page.getByRole('button', { name: /Typed title/ }).click();
  await expect(dialog(page).getByLabel('Description')).toHaveValue('Typed description');
}

test('closing a card with Escape keeps what was typed', async ({ page }) => {
  await typeInCard(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expectKept(page);
});

test('closing a card with a click outside keeps what was typed', async ({ page }) => {
  await typeInCard(page);
  await page.locator('.overlay').click({ position: { x: 5, y: 5 } });
  await expect(dialog(page)).toBeHidden();
  await expectKept(page);
});

test('leaving the board with the browser Back button keeps what was typed', async ({ page }) => {
  await page.goto('./#/how');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Board' }).click();
  await page.getByRole('button', { name: /^TB-7 / }).click();
  await dialog(page).getByLabel('Title', { exact: true }).fill('Typed title');
  await dialog(page).getByLabel('Description').fill('Typed description');
  await page.goBack();
  await expect(dialog(page)).toBeHidden();
  await page.goForward();
  await expectKept(page);
});

test('reloading with a card open keeps what was typed', async ({ page }) => {
  await typeInCard(page);
  await page.reload();
  await expectKept(page);
});
