/**
 * Long jump and triple jump, end to end at phone and desktop width: choose the event, bring in a clip, check each
 * moment, tap two marks for the scale, read the report, share it, see it beside a run. The clip is a synthetic
 * jumper imported as keypoints, so the true distances are known and CI needs no pose model.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodeKeypoints } from '../packages/biomech/src/keypointsFile';
import { synthJump } from '../packages/biomech/src/synth/jump';

test.use({ actionTimeout: 10_000, ...(process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {}) });
const SHOTS = process.env.JUMP_SHOTS; // folder for screenshots, optional

const post = (page: Page, url: string, body: unknown) =>
  page.evaluate(
    async ([u, b]) => {
      const r = await fetch(u as string, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
      if (!r.ok) throw new Error(`${u} ${r.status} ${await r.text()}`);
      return r.status === 204 ? null : r.json();
    },
    [url, body] as const,
  );

async function coachWithAthlete(page: Page) {
  await page.goto('/login');
  const login = 'admin@e2e.test';
  try {
    await post(page, '/api/auth/login', { login, password: 'e2e-initial-pass-123' });
    await post(page, '/api/auth/change-password', { newPassword: 'e2e-admin-pass-456' });
  } catch {
    await post(page, '/api/auth/login', { login, password: 'e2e-admin-pass-456' });
  }
  const username = `jump${Date.now()}`;
  const made = (await post(page, '/api/admin/users', { name: 'Jump Coach', username, plan: 'free' })) as Record<string, unknown>;
  await post(page, '/api/auth/logout', {});
  await post(page, '/api/auth/login', { login: username, password: Object.values(made).find((v) => typeof v === 'string') });
  await post(page, '/api/auth/change-password', { newPassword: 'jump-pass-7890' });
  await page.goto('/athletes/new');
  await page.getByLabel('Name', { exact: true }).fill('Asha Rao');
  await page.getByLabel('Height, cm').fill('175');
  for (const box of await page.getByRole('checkbox').all()) if (await box.isVisible()) await box.check();
  await page.getByRole('button', { name: /add athlete|save/i }).first().click();
  await expect(page).toHaveURL(/\/athletes\/(?!new)/);
}

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const event of ['long_jump', 'triple_jump'] as const) {
  const name = event === 'long_jump' ? 'Long jump' : 'Triple jump';
  test(`${name}: from clip to shared report`, async ({ page, browser }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = async (n: string, p = page) => {
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        await p.screenshot({ path: `${SHOTS}/${info.project.name}-${event}-${n}.png`, fullPage: true });
      }
    };
    await coachWithAthlete(page);
    const s = synthJump({ event, fps: 120, noisePx: 1, heightM: 1.75 });
    const clip = info.outputPath('jump.json');
    writeFileSync(clip, JSON.stringify(encodeKeypoints(s.frames, s.width, s.height)));

    await page.goto(`/analyse`);
    await page.getByRole('radio', { name }).click();
    await expect(page.getByLabel('Treadmill speed, km/h')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: `Filming a ${name.toLowerCase()}` }).filter({ visible: true })).toHaveCount(1);
    await shot('1-setup');
    await page.getByTestId('keypoints-input').setInputFiles(clip);
    await page.getByRole('button', { name: 'Analyse' }).click();

    // 1. moments: all found, one moved by a frame
    await expect(page.getByRole('heading', { name: 'Check each moment' })).toBeVisible();
    const moments = page.getByRole('list', { name: 'Moments' }).getByRole('button');
    await expect(moments).toHaveCount(event === 'long_jump' ? 3 : 7);
    await expect(page.getByText('not set')).toHaveCount(0);
    await moments.nth(1).click();
    const before = await moments.nth(1).innerText();
    await page.getByRole('button', { name: 'One frame on' }).click();
    await page.getByRole('button', { name: 'One frame on' }).click();
    expect(await moments.nth(1).innerText()).not.toBe(before);
    await page.getByRole('button', { name: 'One frame back' }).click();
    await page.getByRole('button', { name: 'One frame back' }).click();
    await shot('2-moments');
    await page.getByRole('button', { name: 'Next: set the scale' }).click();

    // 2. scale: refuses without marks, then two taps each
    await expect(page.getByRole('heading', { name: 'Set the scale' })).toBeVisible();
    await page.getByRole('button', { name: 'Make the report' }).click();
    await expect(page.getByRole('alert')).toContainText('Tap both marks');
    const stage = page.getByTestId('jump-stage');
    const tap = async (fx: number, fy: number) => {
      const at = async (x: number, y: number) => {
        const b = (await stage.boundingBox())!;
        await stage.click({ position: { x: x * b.width, y: y * b.height } });
      };
      await at(fx, fy);
      await expect(page.getByRole('button', { name: 'Whole picture' })).toBeEnabled();
      await at(0.5, 0.5); // the close view is centred on the first tap
    };
    await tap(0.3, 0.8);
    await page.getByRole('radio', { name: /Second mark/ }).click();
    await tap(0.7, 0.8);
    await page.getByRole('radio', { name: /First mark/ }).click();
    await page.getByRole('button', { name: 'Whole picture' }).click();
    await shot('3-marks');
    const metres = 0.4 * s.width * s.truth.mPerPx;
    await page.getByLabel('Distance between the marks, m').fill(metres.toFixed(2));
    await page.getByRole('button', { name: 'Make the report' }).click();

    // 3. report
    await expect(page).toHaveURL(/\/analyses\/.+\/summary/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: `${name} report` })).toBeVisible();
    const take = s.truth.contacts.find((c) => c.role !== 'approach')!;
    const land = s.truth.contacts.at(-1)!;
    const truth = land.x - 0.14 - (take.x + 0.08);
    const shown = Number((await page.locator('.display').first().innerText()).replace('~', ''));
    expect(Math.abs(shown - truth) / truth).toBeLessThan(0.03);
    await expect(page.getByText('Writing the coaching notes')).toHaveCount(0, { timeout: 20_000 });
    if (event === 'triple_jump') await expect(page.getByRole('list', { name: 'Share of the jump' }).getByRole('listitem')).toHaveCount(3);
    await expect(page.locator('main')).not.toContainText(/stride|undefined|NaN|tj_|lj_/);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    await shot('4-summary');
    const base = page.url().replace(/\/summary.*/, '');
    const id = base.split('/').at(-1)!;
    for (const tab of ['measures', 'video', 'drills']) {
      await page.goto(`${base}/${tab}`);
      await expect(page.getByRole('heading', { name: `${name} report` })).toBeVisible();
      if (tab === 'measures') for (const chip of ['In range', 'For context']) await page.getByRole('radio', { name: new RegExp(chip) }).first().click();
      await expect(page.locator('main')).not.toContainText(/stride|undefined|NaN|tj_|lj_/);
      expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
      await shot(`5-${tab}`);
    }
    await page.goto(`${base}/metric/${event === 'long_jump' ? 'takeoff_angle' : 'tj_step_pct'}`);
    await expect(page.getByText('How it was measured')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/stride|undefined|NaN/);
    await shot('6-measure');

    // 4. shared page, logged out
    const { url } = (await post(page, `/api/analyses/${id}/share`, { days: 7 })) as { url: string };
    const guest = await (await browser.newContext({ viewport: page.viewportSize()! })).newPage();
    await guest.goto(new URL(url, page.url()).href);
    await expect(guest.getByRole('heading', { name: /Asha, here is/ })).toBeVisible();
    await guest.getByText('Watch your key moments').click();
    await expect(guest.getByRole('button', { name: 'Landing', exact: true })).toBeVisible();
    await expect(guest.locator('body')).not.toContainText('Rao');
    await shot('7-share', guest);

    // 5. PDF, and the athlete's page
    await page.goto(`${base}/summary`);
    await page.getByRole('button', { name: 'More actions' }).click();
    const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 40_000 }), page.getByRole('button', { name: /PDF/ }).click()]);
    if (SHOTS) await pdf.saveAs(`${SHOTS}/${info.project.name}-${event}.pdf`);
    await page.goto(base);
    await page.goto((await page.evaluate(async (i) => `/athletes/${(await (await fetch(`/api/analyses/${i}`)).json()).athleteId}`, id)) as string);
    await expect(page.locator('main').getByText(new RegExp(`${name} · `)).first()).toBeVisible();
    await shot('8-athlete');
    expect(errors).toEqual([]);
  });
}

test('without marks the report says distances are rough', async ({ page }, info) => {
  await coachWithAthlete(page);
  const s = synthJump({ event: 'long_jump', fps: 60, noisePx: 1 });
  const clip = info.outputPath('jump.json');
  writeFileSync(clip, JSON.stringify(encodeKeypoints(s.frames, s.width, s.height)));
  await page.goto('/analyse?event=long_jump');
  await page.getByTestId('keypoints-input').setInputFiles(clip);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await page.getByRole('button', { name: 'Next: set the scale' }).click();
  await page.getByRole('button', { name: 'I have no marks' }).click();
  await expect(page).toHaveURL(/\/summary/, { timeout: 20_000 });
  await expect(page.getByText(/toe to landing mark, rough/)).toBeVisible();
});

test('when nothing is found, the coach can set every moment by hand', async ({ page }, info) => {
  await coachWithAthlete(page);
  // a clip that stops during the run-up: no jump to find
  const s = synthJump({ event: 'long_jump', fps: 60, approachSteps: 6 });
  const clip = info.outputPath('jump.json');
  writeFileSync(clip, JSON.stringify(encodeKeypoints(s.frames.filter((f) => f.tMs < s.truth.contacts[5].tdMs), s.width, s.height)));
  await page.goto('/analyse?event=long_jump');
  await page.getByTestId('keypoints-input').setInputFiles(clip);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page.getByText('You can still set each moment by hand')).toBeVisible();
  await page.getByRole('button', { name: 'Next: set the scale' }).click();
  await expect(page.getByRole('alert')).toContainText('Still to set');
  const list = page.getByRole('list', { name: 'Moments' }).getByRole('button');
  const slider = page.getByRole('slider');
  for (const [i, f] of [[0, 20], [1, 28], [2, 70]] as const) {
    await list.nth(i).click();
    await slider.fill(String(f));
  }
  await page.getByRole('button', { name: 'Next: set the scale' }).click();
  await expect(page.getByRole('heading', { name: 'Set the scale' })).toBeVisible();
});

/** Opt-in, with the real decoder and pose model: JUMP_CLIP=/path/clip.mp4 E2E_CHANNEL=chrome pnpm e2e e2e/jumps.spec.ts -g "real clip" */
test('real clip reaches the review', async ({ page }) => {
  test.skip(!process.env.JUMP_CLIP, 'set JUMP_CLIP');
  test.setTimeout(170_000);
  await coachWithAthlete(page);
  await page.goto('/analyse?event=triple_jump');
  await page.getByTestId('video-input').setInputFiles(process.env.JUMP_CLIP!);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page.getByRole('heading', { name: 'Check each moment' })).toBeVisible({ timeout: 150_000 });
  const list = page.getByRole('list', { name: 'Moments' }).getByRole('button');
  console.log((await list.allInnerTexts()).join(' | ').replace(/\n/g, ' '));
  const slider = page.getByRole('slider');
  const n = Number(await slider.getAttribute('max'));
  const shots = process.env.JUMP_SHOTS ?? test.info().outputDir;
  const auto = (await page.getByText('not set').count()) === 0;
  for (let i = 0; i < 7; i++) {
    await list.nth(i).click();
    if (!auto) await slider.fill(String(Math.round((n * (i + 1)) / 9)));
    await page.waitForTimeout(500);
    await page.getByTestId('jump-stage').screenshot({ path: `${shots}/real-${i}.png` });
  }
  await page.getByRole('button', { name: 'Next: set the scale' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'I have no marks' }).click();
  await expect(page).toHaveURL(/\/summary/, { timeout: 30_000 });
  await page.screenshot({ path: `${shots}/real-report.png`, fullPage: true });
});
