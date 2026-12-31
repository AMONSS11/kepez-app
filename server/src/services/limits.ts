// Request limits kept in PostgreSQL, so they hold across several server processes.
import type { Queryable } from "../db.ts";
import { AppError } from "../errors.ts";

type Limit = { key: string; max: number; seconds: number };

/** Counts one attempt and refuses it when the window is already full. */
export async function countAttempt(q: Queryable, { key, max, seconds }: Limit) {
  const { rows } = await q.query<{ hits: number; wait: number }>(
    `INSERT INTO rate_limits AS r (key, window_start, hits) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       hits = CASE WHEN r.window_start <= now() - make_interval(secs => $2) THEN 1 ELSE r.hits + 1 END,
       window_start = CASE WHEN r.window_start <= now() - make_interval(secs => $2) THEN now() ELSE r.window_start END
     RETURNING hits, ceil(extract(epoch FROM window_start + make_interval(secs => $2) - now()))::int AS wait`,
    [key, seconds],
  );
  if (rows[0]!.hits > max) throw new AppError("rate_limited", { retryAfter: Math.max(1, rows[0]!.wait) });
}

/** Refuses when the window is full, without counting this request. */
export async function assertBelow(q: Queryable, { key, max, seconds }: Limit) {
  const { rows } = await q.query<{ wait: number }>(
    `SELECT ceil(extract(epoch FROM window_start + make_interval(secs => $3) - now()))::int AS wait
     FROM rate_limits WHERE key = $1 AND hits >= $2 AND window_start > now() - make_interval(secs => $3)`,
    [key, max, seconds],
  );
  if (rows[0]) throw new AppError("rate_limited", { retryAfter: Math.max(1, rows[0].wait) });
}

export async function clearAttempts(q: Queryable, key: string) {
  await q.query("DELETE FROM rate_limits WHERE key = $1", [key]);
}
