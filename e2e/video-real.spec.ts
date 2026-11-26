/**
 * A real clip, analysed in the browser with "keep video" on, then the Video tab opened: no page errors and
 * the video and skeleton are on screen. Opt-in because it needs a clip outside the repo and takes a minute:
 *   REPRO_CLIP=/path/to/side-view.mp4 pnpm e2e e2e/video-real.spec.ts
 */
import { expect, test } from '@playwright/test';
import { adminLogin, login } from './layout-helpers';

test.use({ channel: 'msedge' });
test.setTimeout(8 * 60_000);

test('real clip, keep video, open the video tab', async ({ page }) => {
  test.skip(!process.env.REPRO_CLIP, 'set REPRO_CLIP to a side-view running clip');
  const logs: string[] = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}\n${e.stack ?? ''}`));
  const tag = `vid${Date.now()}`;
  await adminLogin(page);
  await page.getByLabel('Name', { exact: true }).fill('Video Coach');
  await page.getByLabel('Username', { exact: true }).fill(tag);
  await page.getByRole('button', { name: 'Create account' }).click();
  const otp = (await page.getByTestId('one-time-password').innerText()).trim();
  await page.getByRole('button', { name: 'Done, hide it' }).click();
  await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).filter({ visible: true }).first().click();
  await login(page, tag, otp);
  await page.getByLabel('New password', { exact: true }).fill('video-pass-7890');
  await page.getByLabel('New password again').fill('video-pass-7890');
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.goto('/athletes/new');
  await page.getByLabel('Name', { exact: true }).fill('Video Runner');
  await page.getByLabel('Height, cm').fill('175');
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await page.goto('/analyse');
  await page.getByLabel('Treadmill speed, km/h').fill('10');
  await page.getByTestId('video-input').setInputFiles(process.env.REPRO_CLIP!);
  await page.getByText('More options').click();
  await page.getByLabel(/Keep the video/).check();
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/\/summary$/, { timeout: 6 * 60_000 });
  await page.getByRole('navigation', { name: 'Run sections' }).getByRole('link', { name: 'Video' }).click();
  // the clip is painted with the skeleton onto one canvas; it must have real, non-blank pixels
  const canvas = page.getByRole('img').first();
  await expect(canvas).toBeVisible();
  await expect
    .poll(() =>
      canvas.evaluate((c) => {
        const el = c as HTMLCanvasElement;
        const px = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
        const seen = new Set<number>();
        for (let i = 0; i < px.length; i += 4 * 997) seen.add((px[i] >> 4) * 256 + (px[i + 1] >> 4) * 16 + (px[i + 2] >> 4));
        return seen.size;
      }),
    )
    .toBeGreaterThan(20);
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Toe-off' })).toBeVisible();
  await page.getByRole('button', { name: 'Toe-off' }).click();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByText('This section hit an unexpected error')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('video-tab.png'), fullPage: true });
  expect(logs.filter((l) => l.startsWith('pageerror')), 'page errors').toEqual([]);
});
