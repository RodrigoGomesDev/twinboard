import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

const list = (page: Page, title: string) => page.locator('.list', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}\\b`) }) });
const card = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

async function addCard(page: Page, title: string) {
  await list(page, 'To do').getByRole('button', { name: '+ Add a card' }).click();
  await page.getByLabel('New card title').fill(title);
  await page.getByLabel('New card title').press('Enter');
  await page.getByLabel('New card title').press('Escape');
}

async function moveRight(page: Page, name: RegExp) {
  await card(page, name).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
}

/** The lists and cards on screen, in order. */
const boardOf = (page: Page) =>
  page.locator('.list').evaluateAll((lists) => lists.map((l) => [l.querySelector('.list-title')?.firstChild?.textContent, ...[...l.querySelectorAll('.card')].map((c) => c.getAttribute('aria-label'))]));

/** Shares the starter board and opens the link in a second browser profile, as a phone would. */
async function laptopAndPhone(browser: Browser) {
  const laptopContext = await browser.newContext();
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const laptop = await laptopContext.newPage();
  const phone = await phoneContext.newPage();
  await laptop.goto('./');
  await card(laptop, 'Open on your phone').click();
  await card(laptop, 'Create the link').click();
  const link = await laptop.getByLabel('Board link').inputValue();
  await expect(laptop.getByRole('img', { name: 'QR code' })).toBeVisible();
  await laptop.keyboard.press('Escape');
  await expect(laptop.getByText('Live · only this screen')).toBeVisible();
  await phone.goto(link);
  await expect(laptop.getByText('Live on 2 screens')).toBeVisible();
  await expect(phone.getByText('Live on 2 screens')).toBeVisible();
  return { laptop, phone, laptopContext, phoneContext, link };
}

test('two tabs of one browser show each other’s edits, and both can edit at once', async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await Promise.all([a.goto('./'), b.goto('./')]);
  await expect(a.locator('.card')).toHaveCount(8);
  await expect(b.locator('.card')).toHaveCount(8);
  await Promise.all([addCard(a, 'From tab A'), addCard(b, 'From tab B')]);
  for (const page of [a, b]) {
    await expect(card(page, /From tab A/)).toBeVisible();
    await expect(card(page, /From tab B/)).toBeVisible();
  }
  expect(await boardOf(a)).toEqual(await boardOf(b));
  const before = await boardOf(a);
  await a.reload();
  await expect(card(a, /From tab B/)).toBeVisible();
  expect(await boardOf(a)).toEqual(before);
});

test('starting over in one tab starts over in the other', async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await a.goto('./');
  await b.goto('./');
  await addCard(a, 'Soon gone');
  await expect(card(b, /Soon gone/)).toBeVisible();
  a.on('dialog', (d) => void d.accept());
  await card(a, 'Start over').click();
  for (const page of [a, b]) {
    await expect(card(page, /Soon gone/)).toHaveCount(0);
    await expect(page.locator('.card')).toHaveCount(8);
  }
});

test('a phone opens the link and both screens stay the same', async ({ browser }) => {
  const { laptop, phone } = await laptopAndPhone(browser);
  await moveRight(laptop, /^TB-7 /);
  await expect(list(phone, 'Doing').getByRole('button', { name: /^TB-7 / })).toBeVisible();
  await addCard(phone, 'Written on the phone');
  await expect(card(laptop, /Written on the phone/)).toBeVisible();
  expect(await boardOf(laptop)).toEqual(await boardOf(phone));
});

test('edits made while the phone is offline cross over when it is back', async ({ browser }) => {
  const { laptop, phone, phoneContext } = await laptopAndPhone(browser);
  await phoneContext.setOffline(true);
  await expect(phone.getByText('Offline · keeps working')).toBeVisible();
  await addCard(phone, 'Written in the subway');
  await expect(phone.getByText('Offline · 1 change waiting')).toBeVisible();
  await moveRight(laptop, /^TB-14 /);
  await phoneContext.setOffline(false);
  await expect(card(laptop, /Written in the subway/)).toBeVisible();
  await expect(list(phone, 'Doing').getByRole('button', { name: /^TB-14 / })).toBeVisible();
  await expect(phone.getByText('Live on 2 screens')).toBeVisible();
  expect(await boardOf(laptop)).toEqual(await boardOf(phone));
});

test('typing in a card is not interrupted by a change from another screen', async ({ browser }) => {
  const { laptop, phone } = await laptopAndPhone(browser);
  await card(laptop, /^TB-7 /).click();
  const text = laptop.getByRole('dialog').getByLabel('Description');
  await text.fill('Half a sen');
  await addCard(phone, 'Meanwhile');
  await expect(laptop.locator('.card', { hasText: 'Meanwhile' })).toBeAttached();
  await expect(text).toBeFocused();
  await laptop.keyboard.type('tence');
  await expect(text).toHaveValue('Half a sentence');
  await laptop.keyboard.press('Escape');
  await expect(card(laptop, /^TB-7 /)).toBeVisible();
});

test('a link with no board says so', async ({ page }) => {
  await page.goto(`./#/b/s-${'x'.repeat(22)}`);
  await expect(page.getByText('This link has no board.')).toBeVisible();
  await page.getByRole('link', { name: 'Go to my board' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Release 2.4' })).toBeVisible();
});
