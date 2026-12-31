/**
 * Plans (docs/PLANS_DESIGN.md) through the screens: the admin edits a plan's number, gives a coach a plan and
 * a custom number, Activity records it, and the coach sees their plan on Account and in the report notes.
 * (No AI key is set in e2e, so the counting itself is covered by the API tests in apps/api/test/plans.test.ts.)
 */
import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { adminLogin, expectGoodLayout, login } from './layout-helpers';

const FIXTURE = resolve(process.cwd(), 'packages/biomech/test/fixtures/synthetic-side-120fps.json');

test('admin sets plans; the coach sees theirs', async ({ page }, info) => {
  test.setTimeout(120_000);
  const tag = `plan${info.project.name}${Date.now() % 100000}`;
  await adminLogin(page);

  // Admin › Plans: Free goes from 10 to 2 AI notes tries a month
  await page.goto('/admin/plans');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
  await page.getByRole('button', { name: /^Free/ }).click();
  await page.getByLabel('AI notes tries per month').fill('2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/Saved\. Applies now to/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Free.*2 AI notes tries a month/ })).toBeVisible();
  await expectGoodLayout(page, '/admin/plans');

  // a new coach on Premium, then moved to Free with a custom number of 0
  await page.goto('/admin');
  await page.getByLabel('Name', { exact: true }).fill('Plan Coach');
  await page.getByLabel('Username', { exact: true }).fill(tag);
  await page.locator('form').filter({ hasText: 'Add a coach' }).getByRole('radio', { name: 'Premium', exact: true }).click();
  await page.getByRole('button', { name: 'Create account' }).click();
  const otp = (await page.getByTestId('one-time-password').innerText()).trim();
  await page.getByRole('button', { name: 'Done, hide it' }).click();
  const row = page.getByRole('row').filter({ hasText: tag });
  await expect(row.getByText('Premium')).toBeVisible();
  await expect(row.getByText('AI 0 of 60')).toBeVisible();
  await row.getByRole('button', { name: 'Change plan' }).click();
  const panel = page.getByRole('group', { name: 'Plan for Plan Coach' });
  await panel.getByRole('radio', { name: 'Free', exact: true }).click();
  await panel.getByLabel(/Custom number for this coach/).fill('0');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByText('AI 0 of 0')).toBeVisible();
  await expect(row.getByText('Free')).toBeVisible();

  await page.goto('/admin/activity');
  await expect(page.getByText(/Changed a coach’s plan.*\(Premium → Free\)/).first()).toBeVisible();
  await expect(page.getByText(/Changed a plan.*\(Free: AI notes 10 a month → 2 a month\)/).first()).toBeVisible();

  // the coach: Account shows the plan; the report notes say AI notes are not included
  await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();
  await login(page, tag, otp);
  await page.getByLabel('New password', { exact: true }).fill('plan-coach-pass-7890');
  await page.getByLabel('New password again').fill('plan-coach-pass-7890');
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.goto('/account');
  await expect(page.getByText('Your plan', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Free' })).toBeVisible();
  await expect(page.getByText('AI notes are not included in your plan.')).toBeVisible();
  await expectGoodLayout(page, '/account (coach)');

  await page.goto('/athletes/new');
  await page.getByLabel('Name', { exact: true }).fill('Plan Runner');
  await page.getByLabel('Height, cm').fill('170');
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await expect(page).toHaveURL(/\/athletes\/(?!new)/); // saved, before moving on
  await page.getByRole('link', { name: /New analysis|Film a first run/ }).first().click();
  await page.getByLabel('Treadmill speed, km/h').fill('10');
  await page.getByTestId('keypoints-input').setInputFiles(FIXTURE);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/\/summary$/, { timeout: 30000 });
  await page.getByRole('navigation', { name: 'Run sections' }).getByRole('link', { name: 'Measures' }).click();
  await page.getByText('More from the coach notes').click();
  await expect(page.getByText(/AI notes are not included in your plan/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write these notes with AI' })).toHaveCount(0);
});
