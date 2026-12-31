/**
 * Thin fetch wrapper. Cookie session auth (HttpOnly cookie, never localStorage). Every response is Zod-parsed.
 */
import { z } from 'zod';
import * as S from '@stridewise/shared';
import type { PlanId } from '@stridewise/shared';
import { watchQuiet, withLimit } from '../video/watchdog';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Opts = { method?: string; body?: unknown; signal?: AbortSignal; raw?: boolean };

let onUnauthorised: (() => void) | null = null;
export const setUnauthorisedHandler = (fn: (() => void) | null) => {
  onUnauthorised = fn;
};

async function request<T>(path: string, schema: z.ZodType<T> | null, opts: Opts = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? 'GET', credentials: 'same-origin', signal: opts.signal, headers: {} };
  if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  if (!res.ok) {
    let msg = res.statusText || 'Something went wrong';
    try {
      const j = S.errorBody.safeParse(await res.json());
      if (j.success) msg = j.data.error;
    } catch {
      /* not JSON */
    }
    if (res.status === 401 && !path.startsWith('/api/auth/login') && onUnauthorised) onUnauthorised();
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204 || schema === null) return undefined as T;
  const data = await res.json();
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    console.error('Unexpected response from', path, parsed.error.issues.slice(0, 3));
    throw new ApiError(500, 'The server sent something unexpected. Try again.');
  }
  return parsed.data;
}

export const api = {
  // auth
  /** the user, and for coaches their plan and this month's AI notes tries */
  me: () => request('/api/auth/me', S.me),
  /** `login` is a username or an email address */
  login: (login: string, password: string) => request('/api/auth/login', S.user, { method: 'POST', body: { login, password } }),
  logout: () => request('/api/auth/logout', null, { method: 'POST', body: {} }),
  changePassword: (currentPassword: string | undefined, newPassword: string) =>
    request('/api/auth/change-password', S.user, { method: 'POST', body: currentPassword ? { currentPassword, newPassword } : { newPassword } }),

  // admin
  users: () => request('/api/admin/users', z.array(S.adminUser)),
  createCoach: (name: string, username: string, email: string, plan: PlanId = 'free') =>
    request('/api/admin/users', S.createCoachResponse, { method: 'POST', body: { name, username, plan, ...(email ? { email } : {}) } }),
  /** a coach's plan and/or custom monthly AI notes tries (null = the plan's number) */
  setCoachPlan: (id: string, b: { plan?: PlanId; aiAllowance?: number | null }) =>
    request(`/api/admin/users/${encodeURIComponent(id)}`, S.patchUserResponse, { method: 'PATCH', body: b }),
  plans: () => request('/api/admin/plans', z.array(S.adminPlan)),
  putPlans: (plans: { id: PlanId; label: string; aiTriesMonth: number | null; visionAllowed: boolean }[]) =>
    request('/api/admin/plans', z.array(S.adminPlan), { method: 'PUT', body: { plans } }),
  support: () => request('/api/auth/support', z.object({ email: z.string().nullable() })),
  updateMe: (b: { name?: string; username?: string; email?: string; currentPassword?: string }) => request('/api/auth/me', S.user, { method: 'PATCH', body: b }),
  deleteUser: (id: string) => request(`/api/admin/users/${encodeURIComponent(id)}`, S.deleteUserResponse, { method: 'DELETE' }),
  /** The server picks the PDF design; `base` is /api/analyses/:id or /api/share/:token */
  pdfDesign: (base: string) => request(`${base}/pdf-design`, S.pdfDesign),
  patchUser: (id: string, action: 'deactivate' | 'reactivate' | 'reset_password') =>
    request(`/api/admin/users/${encodeURIComponent(id)}`, S.patchUserResponse, { method: 'PATCH', body: { action } }),
  adminBands: () => request('/api/admin/bands', z.array(S.adminBand)),
  activity: () => request('/api/admin/activity', z.object({ usage: z.array(z.record(z.string(), z.any())), events: z.array(z.record(z.string(), z.any())) })),
  athleteShares: (id: string) =>
    request(
      `/api/athletes/${encodeURIComponent(id)}/shares`,
      z.array(z.object({ id: z.string(), analysisId: z.string(), createdAt: z.number(), expiresAt: z.number(), runAt: z.number(), view: z.string() })),
    ),
  shares: (id: string) => request(`/api/analyses/${encodeURIComponent(id)}/shares`, z.array(z.object({ id: z.string(), createdAt: z.number(), expiresAt: z.number() }))),
  revokeShare: (id: string, shareId: string) => request(`/api/analyses/${encodeURIComponent(id)}/shares/${encodeURIComponent(shareId)}`, null, { method: 'DELETE' }),
  putBands: (bands: S.BandRow[]) => request('/api/admin/bands', z.array(S.band), { method: 'PUT', body: { bands } }),
  adminDrills: () => request('/api/admin/drills', z.array(S.drill)),
  createDrill: (d: z.input<typeof S.createDrillBody>) => request('/api/admin/drills', S.drill, { method: 'POST', body: d }),
  patchDrill: (id: string, d: z.input<typeof S.patchDrillBody>) =>
    request(`/api/admin/drills/${encodeURIComponent(id)}`, S.drill, { method: 'PATCH', body: d }),
  settings: () => request('/api/admin/settings', S.settingsResponse),
  putSettings: (s: S.Settings) => request('/api/admin/settings', S.settingsResponse, { method: 'PUT', body: s }),
  putApiKey: (provider: S.Settings['llmProvider'], apiKey: string) =>
    request(`/api/admin/settings/keys/${provider}`, S.settingsResponse, { method: 'PUT', body: { apiKey } }),
  removeApiKey: (provider: S.Settings['llmProvider']) => request(`/api/admin/settings/keys/${provider}`, S.settingsResponse, { method: 'DELETE' }),
  testApiKey: (provider: S.Settings['llmProvider'], apiKey?: string) =>
    request(`/api/admin/settings/keys/${provider}/test`, S.keyTestResponse, { method: 'POST', body: apiKey ? { apiKey } : {} }),

  // reference data
  bands: () => request('/api/bands', z.array(S.band)),
  drills: () => request('/api/drills', z.array(S.drill)),

  // athletes
  athletes: () => request('/api/athletes', z.array(S.athlete)),
  athlete: (id: string) => request(`/api/athletes/${encodeURIComponent(id)}`, S.athlete),
  createAthlete: (b: z.input<typeof S.createAthleteBody>) => request('/api/athletes', S.athlete, { method: 'POST', body: b }),
  patchAthlete: (id: string, b: z.input<typeof S.patchAthleteBody>) =>
    request(`/api/athletes/${encodeURIComponent(id)}`, S.athlete, { method: 'PATCH', body: b }),
  deleteAthlete: (id: string) => request(`/api/athletes/${encodeURIComponent(id)}`, null, { method: 'DELETE' }),
  athleteAnalyses: (id: string) => request(`/api/athletes/${encodeURIComponent(id)}/analyses`, z.array(S.analysisSummary)),

  // analyses
  /** A phone that changes network mid-save can leave the request open for ever: give up so the coach can try again. */
  createAnalysis: (b: S.CreateAnalysisBody) => {
    const ctrl = new AbortController();
    return withLimit(request('/api/analyses', S.analysisDetail, { method: 'POST', body: b, signal: ctrl.signal }), 90_000, 'the server').catch((e) => {
      ctrl.abort();
      throw e instanceof ApiError ? e : new ApiError(0, 'The server took too long to answer. Check your connection and try again.');
    });
  },
  analysis: (id: string) => request(`/api/analyses/${encodeURIComponent(id)}`, S.analysisDetail),
  deleteAnalysis: (id: string) => request(`/api/analyses/${encodeURIComponent(id)}`, null, { method: 'DELETE' }),
  keypoints: (url: string) => request(url, S.keypointsFile),
  /** Returns the stored coaching notes; the server writes them only once per analysis. */
  insights: (id: string, regenerate = false) =>
    request(`/api/analyses/${encodeURIComponent(id)}/insights`, S.insightResponse, { method: 'POST', body: regenerate ? { regenerate: true } : {} }),
  share: (id: string, days: 1 | 7 | 14 | 30) =>
    request(`/api/analyses/${encodeURIComponent(id)}/share`, S.createShareResponse, { method: 'POST', body: { days } }),
  sharedReport: (token: string) => request(`/api/share/${encodeURIComponent(token)}`, S.sharedReport),
  /** Stores the video with a report. XHR rather than fetch, so the upload can report its progress. */
  uploadVideo(id: string, file: Blob, onProgress?: (pct: number) => void) {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/analyses/${encodeURIComponent(id)}/video`);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      const fail = (status: number) => {
        dog.stop();
        reject(new ApiError(status, 'The video could not be saved. The report is saved without it.'));
      };
      // an upload that stops moving must not keep the finished report from opening
      const dog = watchQuiet(60_000, () => {
        xhr.abort();
        fail(0);
      });
      xhr.upload.onprogress = (e) => {
        dog.touch();
        if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => (dog.stop(), xhr.status >= 200 && xhr.status < 300 ? resolve() : fail(xhr.status));
      xhr.onerror = () => fail(0);
      xhr.send(file);
    });
  },
};

export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong. Try again.';
