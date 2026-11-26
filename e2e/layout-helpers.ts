/**
 * Screenshot-free layout checks for the UX rebuild (stridewise-ux-rebuild-pack/docs/BUILD_ORDER.md):
 * no horizontal overflow, no text under 13 px, every control at least 44 px in its smaller dimension.
 */
import { expect, type Page } from '@playwright/test';

export const ADMIN = { login: 'admin@e2e.test', initial: 'e2e-initial-pass-123', final: 'e2e-admin-pass-456' };

export async function login(page: Page, who: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(who);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** Signs in as the seeded admin, setting the final password the first time. */
export async function adminLogin(page: Page) {
  await login(page, ADMIN.login, ADMIN.initial);
  const changed = await page
    .waitForURL(/\/change-password$/, { timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  if (changed) {
    await page.getByLabel('New password', { exact: true }).fill(ADMIN.final);
    await page.getByLabel('New password again').fill(ADMIN.final);
    await page.getByRole('button', { name: 'Save password' }).click();
  } else if (!/\/admin/.test(page.url())) {
    await login(page, ADMIN.login, ADMIN.final);
  }
  await expect(page).toHaveURL(/\/admin$/);
}

export type LayoutProblems = { overflowPx: number; smallText: string[]; smallControls: string[] };

/** Measures the current page. Inline text links inside sentences are text, not controls, and are skipped. */
export async function measureLayout(page: Page): Promise<LayoutProblems> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && !el.closest('[hidden],.visually-hidden,dialog:not([open])');
    };
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
    const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    const smallText: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (el instanceof SVGElement || el.closest('svg') || !visible(el)) continue;
      const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0);
      if (!hasText) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 13) smallText.push(`${name(el)} ${size}px`);
    }
    const smallControls: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('a[href], button, select, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea, [role=radio], summary'))) {
      if (!visible(el)) continue;
      // a link inside running text is part of the sentence
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li, dd, label, span.small, .small')) continue;
      const r = el.getBoundingClientRect();
      if (Math.min(r.width, r.height) < 43.5) smallControls.push(`${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return { overflowPx, smallText, smallControls };
  });
}

export async function expectGoodLayout(page: Page, where: string) {
  const p = await measureLayout(page);
  expect(p.overflowPx, `${where}: horizontal overflow`).toBeLessThanOrEqual(1);
  expect(p.smallText, `${where}: text under 13 px`).toEqual([]);
  expect(p.smallControls, `${where}: controls under 44 px`).toEqual([]);
}
