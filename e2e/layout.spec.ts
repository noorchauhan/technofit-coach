/**
 * Layout checks at 390 and 1280 px (each Playwright project) for the rebuilt screens:
 * no horizontal overflow, no text under 13 px, every control at least 44 px.
 */
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { adminLogin, expectGoodLayout, login, measureLayout } from './layout-helpers';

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
  await expect(page.getByText('Working on').first()).toBeVisible();
  await expect(page.getByRole('link', { name: /· latest/ })).toBeVisible();
  if (page.viewportSize()!.width >= 1024) {
    // screen A: athletes | runs | "Choose a run"; picking a run opens it in column 3 without a reload
    await expect(page.getByRole('complementary', { name: 'Athletes' })).toBeVisible();
    await expect(page.getByText('Choose a run')).toBeVisible();
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
    await page.getByRole('link', { name: /· latest/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Run report' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
    await expect(page.getByRole('link', { name: /· latest/ })).toHaveAttribute('aria-current', 'true');
    await expectGoodLayout(page, 'workspace with a run');
  } else {
    await expect(page.getByRole('button', { name: 'Compare runs' })).toBeDisabled();
    await expectGoodLayout(page, 'athlete');
  }
});

test('coach home: 60 athletes, search as you type, groups, layout', async ({ page }, info) => {
  await coachWithRun(page, `${info.project.name}-sq-${Date.now()}`);
  // 59 more athletes through the API, with the coach's own session
  await page.evaluate(async () => {
    for (let i = 0; i < 59; i++) {
      await fetch('/api/athletes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Squad Member ${String(i).padStart(2, '0')}`, heightCm: 170, consent: true }),
      });
    }
  });
  await page.goto('/athletes');
  await expect(page.getByText('60 in your squad')).toBeVisible();
  await expect(page.getByRole('radio', { name: /^All 60/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('region', { name: 'Recently filmed' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Not filmed yet' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Retest due' })).toHaveCount(0); // empty groups are hidden
  await expectGoodLayout(page, 'athletes (60)');
  await page.getByLabel('Search athletes').fill('member 07');
  await expect(page.getByRole('link', { name: /Squad Member 07/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Squad Member 08/ })).toHaveCount(0);
  await page.getByLabel('Search athletes').fill('nobody here');
  await expect(page.getByText(/No athlete called/)).toBeVisible();
  await page.getByLabel('Search athletes').fill('');
  await page.getByRole('radio', { name: /^Not filmed/ }).click();
  await expect(page.getByRole('region', { name: 'Recently filmed' })).toHaveCount(0);
});

test('admin: coach cards, filters and ranges list pass the layout checks', async ({ page }) => {
  await adminLogin(page);
  await expect(page.getByRole('radio', { name: /^Active/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('You see counts only')).toBeVisible();
  await expectGoodLayout(page, '/admin');
  await page.goto('/admin/bands');
  await page.getByRole('button', { name: /^Cadence/ }).first().click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await expectGoodLayout(page, '/admin/bands');
});

/** Visits each route and collects every problem, so one run shows the whole list. */
async function sweep(page: Page, routes: string[]) {
  const problems: string[] = [];
  for (const r of routes) {
    await page.goto(r);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main').first()).toBeVisible();
    const p = await measureLayout(page);
    if (p.overflowPx > 1) problems.push(`${r}: ${p.overflowPx}px sideways`);
    for (const t of p.smallText) problems.push(`${r}: small text ${t}`);
    for (const c of p.smallControls) problems.push(`${r}: small control ${c}`);
  }
  return problems;
}

test('every coach, athlete and public route passes the layout checks', async ({ page }, info) => {
  test.setTimeout(120_000);
  const run = await coachWithRun(page, `sweep${info.project.name}${Date.now() % 100000}`);
  const runId = run.split('/').pop()!;
  const { athleteId } = (await (await page.request.get(`/api/analyses/${runId}`)).json()) as { athleteId: string };
  const athleteHref = `/athletes/${athleteId}`;
  const share = await page.request.post(`/api/analyses/${runId}/share`, { data: { days: 7 } });
  expect(share.status()).toBe(201);
  const { url: shareUrl } = (await share.json()) as { url: string };
  const coachRoutes = [
    '/athletes',
    athleteHref,
    `${athleteHref}/edit`,
    '/athletes/new',
    '/analyse',
    `${run}/summary`,
    `${run}/measures`,
    `${run}/video`,
    `${run}/drills`,
    `${run}/metric/cadence`,
    '/account',
    '/help',
    '/privacy',
  ];
  const problems = await sweep(page, coachRoutes);
  await page.context().clearCookies();
  problems.push(...(await sweep(page, [shareUrl, '/login'])));
  expect(problems).toEqual([]);
});

test('every admin route passes the layout checks', async ({ page }) => {
  await adminLogin(page);
  expect(await sweep(page, ['/admin', '/admin/plans', '/admin/bands', '/admin/drills', '/admin/settings', '/admin/activity', '/account'])).toEqual([]);
});
