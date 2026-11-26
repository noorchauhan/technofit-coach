/**
 * Layout checks at 390 and 1280 px (each Playwright project) for the rebuilt screens:
 * no horizontal overflow, no text under 13 px, every control at least 44 px.
 */
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { adminLogin, expectGoodLayout, login } from './layout-helpers';

const FIXTURE = resolve(process.cwd(), 'packages/biomech/test/fixtures/synthetic-side-120fps.json');

/** A fresh coach with one athlete and one run, through the app's own screens. Returns the run URL base. */
async function coachWithRun(page: Page, tag: string) {
  await adminLogin(page);
  await page.getByLabel('Name', { exact: true }).fill(`Layout ${tag}`);
  await page.getByLabel('Username', { exact: true }).fill(`layout-${tag}`);
  await page.getByRole('button', { name: 'Create account' }).click();
  const otp = (await page.getByTestId('one-time-password').innerText()).trim();
  await page.getByRole('button', { name: 'Done, hide it' }).click();
  await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();
  await login(page, `layout-${tag}`, otp);
  await page.getByLabel('New password', { exact: true }).fill('layout-pass-7890');
  await page.getByLabel('New password again').fill('layout-pass-7890');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/athletes$/);
  await page.goto('/athletes/new');
  await page.getByLabel('Name', { exact: true }).fill('Layout Runner');
  await page.getByLabel('Height, cm').fill('172');
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Layout Runner' })).toBeVisible();
  await page.getByRole('link', { name: /New analysis|Film a first run/ }).first().click();
  await page.getByLabel('Treadmill speed, km/h').fill('8.6');
  await page.getByTestId('keypoints-input').setInputFiles(FIXTURE);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/\/analyses\/[^/]+\/summary$/, { timeout: 30000 });
  return page.url().replace(/\/summary$/, '');
}

test('rebuild components: 44 px controls, no small text, no sideways scroll', async ({ page }) => {
  await adminLogin(page);
  await page.goto('/lab/components');
  await expect(page.getByTestId('components-lab')).toBeVisible();
  await expectGoodLayout(page, '/lab/components');
  await expect(page.getByRole('navigation', { name: 'Demo tabs' }).getByRole('link', { name: 'Summary' })).toHaveAttribute('aria-current', 'page');
});

test('run tabs: summary fits, every tab passes the layout checks', async ({ page }, info) => {
  const base = await coachWithRun(page, `${info.project.name}-${Date.now()}`);
  await expect(page.getByText('One thing to work on')).toBeVisible();
  // the focus is visible without scrolling, and the summary is short
  const focusBox = await page.locator('.focus-ink').boundingBox();
  expect(focusBox && focusBox.y + 40 < page.viewportSize()!.height).toBe(true);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (page.viewportSize()!.width < 500) expect(height).toBeLessThan(1400);
  for (const tab of ['summary', 'measures', 'video', 'drills']) {
    await page.goto(`${base}/${tab}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Run report' })).toBeVisible();
    await page.waitForTimeout(300);
    await expectGoodLayout(page, tab);
  }

  // screen C: the athlete page with one run; Compare needs two runs of the same view
  const athleteUrl = await page.locator('a[aria-label^="Back to"]').first().getAttribute('href');
  await page.goto(athleteUrl!);
  await expect(page.getByRole('heading', { level: 1, name: 'Layout Runner' })).toBeVisible();
  await expect(page.getByText('Working on')).toBeVisible();
  await expect(page.getByRole('link', { name: /· latest/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compare runs' })).toBeDisabled();
  await expectGoodLayout(page, 'athlete');
});
