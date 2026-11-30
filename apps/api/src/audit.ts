import type { Context } from 'hono';
import { auditLog } from './db/schema';
import type { AppEnv } from './context';
import { clientIp, newId } from './util';

export async function audit(
  c: Context<AppEnv>,
  action: string,
  target?: { type: string; id: string },
  actorId?: string | null,
  /** a short note shown in Activity, such as "Free → Premium" */
  detail?: string,
) {
  const deps = c.get('deps');
  const actor = actorId !== undefined ? actorId : (c.get('user')?.id ?? null);
  await deps.db.insert(auditLog).values({
    id: newId(),
    actorId: actor,
    action,
    targetType: target?.type ?? null,
    targetId: target?.id ?? null,
    ip: clientIp(c, deps.env.trustProxy),
    detail: detail ?? null,
    createdAt: deps.now(),
  });
}
