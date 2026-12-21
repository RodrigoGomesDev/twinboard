import { expect, test } from '@playwright/test';

test.describe('Portuguese browser', () => {
  test.use({ locale: 'pt-BR' });

  test('opens in Portuguese', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Quadro' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await expect(page.getByRole('button', { name: 'Recomeçar' })).toBeVisible();
  });
});

test('the EN/PT switch changes the words and is remembered', async ({ page }) => {
  await page.goto('./#/two');
  await expect(page.getByRole('heading', { level: 1, name: 'Same board, two devices' })).toBeVisible();
  await page.getByRole('button', { name: 'PT', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'O mesmo quadro em dois aparelhos' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Notebook', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Colocar os dois online' })).toBeVisible();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bring both online' })).toBeVisible();
});
