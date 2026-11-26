/**
 * Definition-of-done flow (docs/BUILD_PLAN.md phase 6), at 1280 px and 390 px:
 * admin creates a coach -> coach logs in with the one-time password and sets their own -> adds an athlete ->
 * analyses a fixture clip in the browser -> report (rule-based notes, no LLM key) -> reopens after a hard refresh ->
 * metric detail -> share link (first name only, works logged out) -> logs out.
 *
 * The "clip" is the synthetic keypoints fixture imported through the analyse screen, so CI needs no pose model or GPU.
 */
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const FIXTURE = resolve(process.cwd(), 'packages/biomech/test/fixtures/synthetic-side-120fps.json');
const ADMIN = { email: 'admin@e2e.test', initial: 'e2e-initial-pass-123', final: 'e2e-admin-pass-456' };

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

async function logout(page: Page) {
  if (!/\/admin/.test(page.url())) await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/login$/);
}

async function adminLogin(page: Page) {
  await login(page, ADMIN.email, ADMIN.initial);
  const changed = await page
    .waitForURL(/\/change-password$/, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (changed) {
    // straight after a one-time password the current one is not asked for again
    await expect(page.getByLabel('Current password')).toHaveCount(0);
    await page.getByLabel('New password', { exact: true }).fill(ADMIN.final);
    await page.getByLabel('New password again').fill(ADMIN.final);
    await page.getByRole('button', { name: 'Save password' }).click();
  } else if (!/\/admin/.test(page.url())) {
    await login(page, ADMIN.email, ADMIN.final);
  }
  await expect(page).toHaveURL(/\/admin$/);
}

test('admin to coach to report to share to logout', async ({ page, browser }, info) => {
  const tag = `${info.project.name}-${Date.now()}`;
  const coachEmail = `coach-${tag}@e2e.test`;

  // admin creates a coach
  await adminLogin(page);
  await expect(page.getByRole('heading', { name: 'Coach accounts' })).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill(`Coach ${info.project.name}`);
  await page.getByLabel('Username', { exact: true }).fill(`coach-${tag}`);
  await page.getByLabel('Email (optional)').fill(coachEmail);
  await page.getByRole('button', { name: 'Create account' }).click();
  const otp = (await page.getByTestId('one-time-password').innerText()).trim();
  expect(otp.length).toBeGreaterThanOrEqual(14);
  await page.getByRole('button', { name: 'Done, hide it' }).click();
  await logout(page);

  // coach logs in and must change password
  await login(page, coachEmail, otp);
  await expect(page).toHaveURL(/\/change-password$/);
  await expect(page.getByLabel('Current password')).toHaveCount(0);
  await page.getByLabel('New password', { exact: true }).fill('coach-pass-7890');
  await page.getByLabel('New password again').fill('coach-pass-7890');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/athletes$/);
  await expect(page.getByText('No athletes yet')).toBeVisible();

  // coaches cannot reach admin screens
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/athletes$/);

  // add an athlete
  await page.getByRole('link', { name: /^Add (your first )?athlete$/ }).first().click();
  await page.getByLabel('Name', { exact: true }).fill('Riya Menon');
  await page.getByLabel('Height, cm').fill('172');
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await expect(page.getByText('The athlete must agree')).toBeVisible();
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Riya Menon' })).toBeVisible();

  // analyse the fixture clip
  await page.getByRole('link', { name: /New analysis|Film a first run/ }).first().click();
  await expect(page.getByRole('heading', { name: 'New analysis', level: 1 })).toBeVisible();
  await page.getByLabel('Treadmill speed, km/h').fill('8.6');
  await page.getByTestId('keypoints-input').setInputFiles(FIXTURE);
  await expect(page.getByText('synthetic-side-120fps.json')).toBeVisible();
  await page.getByRole('button', { name: 'Analyse' }).click();
  // the run opens on its Summary tab
  await expect(page).toHaveURL(/\/analyses\/[^/]+\/summary$/, { timeout: 30000 });
  const runBase = page.url().replace(/\/summary$/, '');

  // run report: one tab at a time, each loadable by URL and after a refresh
  const checkRun = async () => {
    await expect(page.getByRole('heading', { level: 1, name: 'Run report' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Run sections' }).getByRole('link', { name: 'Summary' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('One thing to work on')).toBeVisible();
    await expect(page.getByText(/measures are in range/)).toBeVisible();
  };
  await checkRun();
  await page.reload();
  await checkRun();
  // the old single-page URL redirects to the summary
  await page.goto(runBase);
  await expect(page).toHaveURL(/\/summary$/);

  // measures: only what needs work is open; cadence is in range in this clip
  await page.getByRole('navigation', { name: 'Run sections' }).getByRole('link', { name: 'Measures' }).click();
  await expect(page).toHaveURL(/\/measures$/);
  await page.getByRole('radio', { name: /^In range/ }).click();
  const rhythm = page.getByRole('button', { name: /Rhythm and bounce/ });
  if (await rhythm.count()) await rhythm.click();
  await page.getByRole('link', { name: /^Cadence\s*17\d/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cadence' })).toBeVisible();
  await expect(page.getByText('How it was measured')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/measures$/);

  // video and drills tabs load directly by URL
  await page.goto(`${runBase}/video`);
  await expect(page.getByRole('button', { name: 'Foot strike' })).toBeVisible();
  await page.goto(`${runBase}/drills`);
  await expect(page).toHaveURL(/\/drills$/);
  await page.goto(`${runBase}/summary`);
  await expect(page.getByText('One thing to work on')).toBeVisible();
  const reportUrl = page.url();

  // share: first name only, works without a session
  await page.locator('button:visible', { hasText: /^Share( report)?$/ }).first().click();
  await page.getByRole('button', { name: 'Create link' }).click();
  const shareUrl = (await page.getByLabel('Share link').innerText()).trim();
  expect(shareUrl).toContain('/share/');
  await page.getByRole('button', { name: 'Done' }).click();
  const anon = await browser.newContext();
  const pub = await anon.newPage();
  await pub.goto(shareUrl);
  // the athlete's own page, not the coach report
  await expect(pub.getByRole('heading', { level: 1, name: 'Riya, here is your one thing' })).toBeVisible();
  await expect(pub.getByText('Menon')).toHaveCount(0);
  await expect(pub.getByText('This month')).toBeVisible();
  await pub.getByRole('button', { name: /See your numbers/ }).click();
  await expect(pub.getByText('Cadence')).toBeVisible();
  await expect(pub.getByText(/confidence/i)).toHaveCount(0);
  await expect(pub.getByText(/ideal/i)).toHaveCount(0);
  await anon.close();

  // log out; the report is no longer reachable
  await logout(page);
  await page.goto(reportUrl);
  await expect(page).toHaveURL(/\/login$/);
});

test('keyboard reaches the login controls in order', async ({ page }) => {
  await page.goto('/login');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Username or email')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Show password' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeFocused();
});
