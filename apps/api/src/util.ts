import { createHash, randomBytes } from 'node:crypto';
import type { Context } from 'hono';
import type { ZodType } from 'zod';
import { getConnInfo } from '@hono/node-server/conninfo';

export const newId = () => randomBytes(16).toString('base64url');
export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Not found') => new HttpError(404, what);

/** Parse a JSON body with a Zod schema; 400 with the first issue's message on failure. */
export async function body<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new HttpError(400, 'Request body must be JSON');
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    const path = issue?.path?.length ? `${issue.path.join('.')}: ` : '';
    throw new HttpError(400, issue ? `${path}${issue.message}` : 'Invalid request');
  }
  return r.data;
}

/** Parse a JSON column with a Zod schema. Corrupt rows are a server error, never silently trusted. */
export function parseJson<T>(schema: ZodType<T>, text: string | null | undefined, what: string): T {
  const r = schema.safeParse(text ? JSON.parse(text) : undefined);
  if (!r.success) throw new HttpError(500, `Stored ${what} failed validation`);
  return r.data;
}

export function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const f = c.req.header('x-forwarded-for');
    if (f) return f.split(',')[0].trim();
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
