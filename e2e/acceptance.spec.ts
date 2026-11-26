/**
 * The UX rebuild pack's final acceptance walk-through (docs/BUILD_ORDER.md), at 390 px: a coach with three
 * athletes, one of them with three runs. "Within one screen" means above the bottom of the first viewport.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { adminLogin, login, measureLayout } from './layout-helpers';

const FIXTURE = resolve(process.cwd(), 'packages/biomech/test/fixtures/synthetic-side-120fps.json');

async function onFirstScreen(page: Page, l: Locator, what: string) {
  await expect(l, what).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = (await l.boundingBox())!;
  expect(box.y + box.height, `${what} should be on the first screen`).toBeLessThanOrEqual(page.viewportSize()!.height);
}

async function addAthlete(page: Page, name: string) {
  await page.goto('/athletes/new');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Height, cm').fill('170');
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return page.url();
}

async function analyse(page: Page, athleteUrl: string) {
  await page.goto(`/analyse?athlete=${athleteUrl.split('/').pop()}`);
  await page.getByLabel('Treadmill speed, km/h').fill('10');
  await page.getByTestId('keypoints-input').setInputFiles(FIXTURE);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/\/summary$/, { timeout: 30000 });
}

test('acceptance walk-through on a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the walk-through is defined at 390 px');
  test.setTimeout(180_000);
  const tag = `acc${Date.now() % 1_000_000}`;

  // setup: a coach, three athletes, three runs for one of them
  await adminLogin(page);
  await page.getByLabel('Name', { exact: true }).fill('Acceptance Coach');
  await page.getByLabel('Username', { exact: true }).fill(tag);
  await page.getByRole('button', { name: 'Create account' }).click();
  const otp = (await page.getByTestId('one-time-password').innerText()).trim();
  await page.getByRole('button', { name: 'Done, hide it' }).click();
  await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();
  await login(page, tag, otp);
  await page.getByLabel('New password', { exact: true }).fill('acceptance-pass-7890');
  await page.getByLabel('New password again').fill('acceptance-pass-7890');
  await page.getByRole('button', { name: 'Save password' }).click();
  const main = await addAthlete(page, 'Asha Varma');
  await addAthlete(page, 'Ben Okafor');
  await addAthlete(page, 'Cleo Duarte');
  for (let i = 0; i < 3; i++) await analyse(page, main);

  // 1. Athletes: who needs a retest, within one screen
  await page.goto('/athletes');
  await onFirstScreen(page, page.getByRole('radio', { name: /^Retest due/ }), 'Retest due filter');

  // 2. An athlete: what they are working on and their runs
  await page.getByRole('link', { name: /Asha Varma/ }).first().click();
  await onFirstScreen(page, page.getByText('Working on').first(), 'Working on');
  await onFirstScreen(page, page.getByRole('link', { name: /· latest/ }), 'latest run');

  // 3. The latest run: the one thing to work on and the numbers behind it
  await page.getByRole('link', { name: /· latest/ }).click();
  await expect(page).toHaveURL(/\/summary$/);
  await onFirstScreen(page, page.locator('.focus-ink').first(), 'the one thing to work on');
  const firstMeasure = page.locator('a[href*="/metric/"]').first();
  await onFirstScreen(page, firstMeasure, 'the first number behind it');

  // 4. Measures: only the ones that need work are open
  await page.getByRole('navigation', { name: 'Run sections' }).getByRole('link', { name: 'Measures' }).click();
  await expect(page.getByRole('radio', { name: /^Needs work/ })).toHaveAttribute('aria-checked', 'true');

  // 5. A measure's detail, then back twice to where we were
  const measuresUrl = page.url();
  await page.locator('a[href*="/metric/"]').first().click();
  await expect(page).toHaveURL(/\/metric\//);
  await expect(page.getByText('Strides used')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(measuresUrl);
  await page.goBack();
  await expect(page).toHaveURL(/\/summary$/);

  // 6. Send it to the athlete; logged out, the link shows the athlete page
  await page.getByRole('button', { name: 'Share' }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: /Create link/ }).click();
  const link = (await page.getByLabel('Share link').innerText()).trim();
  const pub = await page.context().browser()!.newPage({ viewport: { width: 390, height: 844 } });
  await pub.goto(link);
  await expect(pub.getByRole('heading', { level: 1, name: 'Asha, here is your one thing' })).toBeVisible();
  await expect(pub.getByText('Varma')).toHaveCount(0);
  await expect(pub.getByRole('heading', { name: 'Run report' })).toHaveCount(0);
  await pub.close();

  // 7. Admin on the phone: deactivate then reactivate the coach without sideways scrolling
  await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();
  await adminLogin(page);
  const row = page.getByRole('row').filter({ hasText: tag });
  await row.getByRole('button', { name: 'Deactivate' }).click();
  await row.getByRole('button', { name: 'Confirm' }).click();
  expect((await measureLayout(page)).overflowPx).toBeLessThanOrEqual(1);
  await page.getByRole('radio', { name: /^Deactivated/ }).click();
  await page.getByRole('row').filter({ hasText: tag }).getByRole('button', { name: 'Reactivate' }).click();
  await page.getByRole('radio', { name: /^Active/ }).click();
  await expect(page.getByRole('row').filter({ hasText: tag })).toBeVisible();
  expect((await measureLayout(page)).overflowPx).toBeLessThanOrEqual(1);
});
