/** Layout checks at 390 and 1280 px (each Playwright project) for the rebuilt screens. */
import { expect, test } from '@playwright/test';
import { adminLogin, expectGoodLayout } from './layout-helpers';

test('rebuild components: 44 px controls, no small text, no sideways scroll', async ({ page }) => {
  await adminLogin(page);
  await page.goto('/lab/components');
  await expect(page.getByTestId('components-lab')).toBeVisible();
  await expectGoodLayout(page, '/lab/components');
  // tabs are links with aria-current on the active one
  await expect(page.getByRole('navigation', { name: 'Demo tabs' }).getByRole('link', { name: 'Summary' })).toHaveAttribute('aria-current', 'page');
});
