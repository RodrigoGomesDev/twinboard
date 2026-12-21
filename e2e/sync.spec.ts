import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Every list of one device's board with the cards in it, in order. */
function boardOf(page: Page, side: 'A' | 'B') {
  return page.locator(`.device-${side} .list`).evaluateAll((lists) =>
    lists.map((l) => ({
      title: l.querySelector('.list-title')?.firstChild?.textContent?.trim(),
      cards: [...l.querySelectorAll('.card')].map((c) => c.getAttribute('aria-label')),
    })),
  );
}

test('two devices that edited offline end with the same board', async ({ page }) => {
  await page.goto('./#/two');
  expect(await boardOf(page, 'A')).not.toEqual(await boardOf(page, 'B'));

  await page.getByRole('button', { name: 'Bring both online' }).click();
  await page.getByRole('radio', { name: 'Fast' }).click();
  await expect(page.getByText('Same board on both devices')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'All 10 changes synced' })).toBeVisible();

  const a = await boardOf(page, 'A');
  expect(a).toEqual(await boardOf(page, 'B'));
  // The later move wins: TB-12 sits in one list only.
  expect(a.flatMap((l) => l.cards).filter((c) => c?.startsWith('TB-12 '))).toHaveLength(1);
});

test('stepping back and forth through the sync', async ({ page }) => {
  await page.goto('./#/two');
  await page.getByRole('button', { name: 'Bring both online' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Go to change 3' }).click();
  await expect(page.getByRole('heading', { name: 'Syncing · 3 of 10' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Syncing · 2 of 10' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Syncing · 4 of 10' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to change 10' }).click();
  await expect(page.getByText('Same board on both devices')).toBeVisible();
});

test('the technical replay ends with equal state hashes', async ({ page }) => {
  await page.goto('./#/how');
  await expect(page.locator('table.replay tbody tr')).toHaveCount(10);
  const hashes = await page.locator('p.muted .mono').allTextContents();
  expect(hashes).toHaveLength(2);
  expect(hashes[0]).toMatch(/^[0-9a-f]{8}$/);
  expect(hashes[0]).toBe(hashes[1]);
});
