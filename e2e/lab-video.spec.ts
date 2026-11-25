/**
 * Real-video smoke test of the browser engine (decoder -> pose worker -> analyse) in /lab.
 * Opt-in: LAB_CLIP=/path/to/clip.(mp4|mov|webm) pnpm e2e e2e/lab-video.spec.ts --project desktop
 * Needs the pose model (pnpm fetch:models). Writes a summary to test-results/lab-video.json.
 */
import { expect, test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

const clip = process.env.LAB_CLIP;
test.skip(!clip, 'set LAB_CLIP to a video file');
test.setTimeout(15 * 60_000);
// H.264 needs a browser with proprietary codecs: LAB_CHANNEL=msedge (or chrome).
if (process.env.LAB_CHANNEL) test.use({ channel: process.env.LAB_CHANNEL });

test('lab analyses a real clip end to end', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
  await page.goto('/lab');
  await page.getByLabel('Seconds to analyse, from the start').fill(process.env.LAB_SECONDS ?? '4');
  await page.locator('input[type=file][accept="video/*"]').setInputFiles(clip!);
  await expect(page.getByRole('heading', { name: 'Result' })).toBeVisible({ timeout: 14 * 60_000 });
  const summary = await page.locator('main .card').filter({ hasText: 'Result' }).locator('p.mono').first().innerText();
  const rows = await page.locator('main table').first().locator('tbody tr').allInnerTexts();
  mkdirSync('test-results', { recursive: true });
  // keep the keypoints for pnpm compare
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download keypoints' }).click();
  await (await dl).saveAs((process.env.LAB_OUT ?? 'test-results/lab-video.json').replace(/\.json$/, '.keypoints.json'));
  const out = process.env.LAB_OUT ?? 'test-results/lab-video.json';
  const events = await page.locator('main table').nth(1).locator('tbody tr').allInnerTexts();
  writeFileSync(out.replace(/\.json$/, '.events.json'), JSON.stringify(events));
  writeFileSync(out, JSON.stringify({ summary, rows, logs: logs.slice(-40) }, null, 1));
  expect(logs.filter((l) => l.startsWith('pageerror'))).toEqual([]);
});
