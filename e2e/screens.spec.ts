/**
 * Screenshot pass over every screen (run with SCREENSHOTS=1). Images go to test-results/screens/<project>/.
 * Also checks that no screen scrolls sideways at 390 px.
 */
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const FIXTURE = resolve(process.cwd(), 'packages/biomech/test/fixtures/synthetic-side-120fps.json');
test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to capture screens');

async function shot(page: Page, project: string, name: string) {
  await page.waitForLoadState('networkidle');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
}

test('capture screens', async ({ page }, info) => {
  const p = info.project.name;
  const tag = `${p}-${Date.now()}`;
  await page.goto('/login');
  await shot(page, p, '01-login');
  await page.getByLabel('Username or email').fill('admin@e2e.test');
  await page.getByLabel('Password', { exact: true }).fill('e2e-initial-pass-123');
  await page.getByRole('button', { name: 'Log in' }).click();
  if (await page.waitForURL(/change-password/, { timeout: 4000 }).then(() => true).catch(() => false)) {
    await shot(page, p, '02-change-password');
    await page.getByLabel('New password', { exact: true }).fill('e2e-admin-pass-456');
    await page.getByLabel('New password again').fill('e2e-admin-pass-456');
    await page.getByRole('button', { name: 'Save password' }).click();
  } else if (!/admin/.test(page.url())) {
    await page.getByLabel('Password', { exact: true }).fill('e2e-admin-pass-456');
    await page.getByRole('button', { name: 'Log in' }).click();
  }
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel('Name', { exact: true }).fill('Arjun Desai');
  await page.getByLabel('Username', { exact: true }).fill(`arjun-${tag}`);
  await page.getByLabel('Email (optional)').fill(`arjun-${tag}@club.test`);
  await page.getByRole('button', { name: 'Create account' }).click();
  const otp = (await page.getByTestId('one-time-password').innerText()).trim();
  await shot(page, p, '03-admin-coaches');
  await page.goto('/admin/bands');
  await shot(page, p, '04-admin-bands');
  await page.goto('/admin/drills');
  await shot(page, p, '05-admin-drills');
  await page.goto('/admin/settings');
  await shot(page, p, '06-admin-settings');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();

  await page.getByLabel('Username', { exact: true }).fill(`arjun-${tag}`);
  await page.getByLabel('Email (optional)').fill(`arjun-${tag}@club.test`);
  await page.getByLabel('Password', { exact: true }).fill(otp);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByLabel('New password', { exact: true }).fill('coach-pass-7890');
  await page.getByLabel('New password again').fill('coach-pass-7890');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/athletes$/);
  await shot(page, p, '07-athletes-empty');
  await page.getByRole('link', { name: /^Add (your first )?athlete$/ }).first().click();
  await shot(page, p, '08-athlete-form');
  await page.getByLabel('Name', { exact: true }).fill('Riya Menon');
  await page.getByLabel('Height, cm').fill('165');
  await page.getByLabel('Typical easy pace, min:s per km').fill('5:30');
  await page.getByLabel('Goals').fill('First half marathon');
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Riya Menon' })).toBeVisible();
  await shot(page, p, '09-athlete-empty');
  for (let i = 0; i < 2; i++) {
    await page.goto('/analyse');
    await page.getByLabel('Athlete').selectOption({ label: 'Riya Menon' });
    if (i === 0) await shot(page, p, '10-analyse');
    await page.getByLabel('Treadmill speed, km/h').fill('9');
    await page.getByTestId('keypoints-input').setInputFiles(FIXTURE);
    await page.getByRole('button', { name: 'Analyse' }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+$/, { timeout: 30000 });
  }
  await expect(page.getByText('Written from the reference ranges')).toBeVisible({ timeout: 15000 });
  await shot(page, p, '11-report');
  await page.getByRole('link', { name: /^Overstride, shank angle/ }).click();
  await shot(page, p, '12-metric');
  await page.goto('/athletes');
  await shot(page, p, '13-athletes');
  await page.getByRole('link', { name: 'Riya Menon' }).filter({ visible: true }).first().click();
  await shot(page, p, '14-athlete-history');
  await page.goto('/account');
  await shot(page, p, '15-account');
  await page.goto('/lab');
  await shot(page, p, '16-lab');
});
