/** Reference data any signed-in user can read: bands for the engine, active drills for reports. */
import { Hono } from 'hono';
import type { AppEnv } from '../context';
import { requireUser } from '../auth/middleware';
import { listBands, listDrills } from '../repo';

export const referenceRoute = new Hono<AppEnv>();
referenceRoute.get('/bands', requireUser(), async (c) => c.json(await listBands(c.get('deps'))));
referenceRoute.get('/drills', requireUser(), async (c) => c.json(await listDrills(c.get('deps'), true)));
