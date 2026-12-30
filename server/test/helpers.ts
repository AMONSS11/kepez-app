// Every test file gets its own empty database, so files can run in parallel.
import { randomBytes, randomUUID } from "node:crypto";
import { after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import type { ApiErrorBody, Booking, MatchStatus, Role, Session } from "../../lib/contract.ts";
import { loadConfig, type Config } from "../src/config.ts";
import { Db } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { createApp } from "../src/http/app.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/postgres";
export const PASSWORD = "gence-1959-dagli";

// Registered once for the whole file: hooks added inside `before` or a test would run too early.
const cleanups: (() => Promise<void>)[] = [];
after(async () => {
  for (const clean of cleanups.reverse()) await clean();
});

export type Reply<T> = { status: number; body: T; error: ApiErrorBody["error"]; headers: Headers; text: string };

export async function startApi(overrides: Record<string, string> = {}) {
  const name = `kepez_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Pool({ connectionString: ADMIN_URL, max: 1 });
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;

  const config: Config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: url.toString(),
    TICKET_SIGNING_KEY: randomBytes(32).toString("hex"),
    CORS_ORIGINS: "https://localhost,https://club.example",
    TRUST_PROXY: "true",
    ...overrides,
  });
  const db = new Db(config.databaseUrl, 15);
  await migrate(db);
  const app = createApp({ db, config });

  cleanups.push(async () => {
    await db.close();
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  });

  async function call<T = unknown>(
    method: string,
    path: string,
    opts: { token?: string; body?: unknown; ip?: string; raw?: string; headers?: Record<string, string> } = {},
  ): Promise<Reply<T>> {
    const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? "203.0.113.1", ...opts.headers };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const payload = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
    if (payload !== undefined) headers["content-type"] ??= "application/json";
    const res = await app.request(path, { method, headers, body: payload });
    const text = await res.text();
    const json = res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined;
    return {
      status: res.status,
      body: json as T,
      error: (json as ApiErrorBody | undefined)?.error as ApiErrorBody["error"],
      headers: res.headers,
      text,
    };
  }

  let userCount = 0;
  /** Registers through the real endpoint, then sets the role directly in the database. */
  async function user(role: Role = "fan", fullName = "Aysel Məmmədova") {
    userCount += 1;
    const email = `user${userCount}@example.com`;
    const reg = await call<Session>("POST", "/v1/auth/register", {
      body: { email, password: PASSWORD, fullName },
      ip: `198.51.100.${userCount % 250}`,
    });
    assert.equal(reg.status, 201, reg.text);
    if (role !== "fan") await db.query("UPDATE users SET role = $1 WHERE id = $2", [role, reg.body.user.id]);
    return { id: reg.body.user.id, email, token: reg.body.token, fullName };
  }

  /** Sectors A (2 rows of 10, open) and B (1 row of 5, closed), and C without a seat plan. */
  async function stadium() {
    await db.query(`INSERT INTO sectors (id, tier, map_x, map_y, map_w, map_h) VALUES
      ('A', 'r', 0, 0, 10, 10), ('B', 'g', 10, 0, 10, 10), ('C', 'd', 20, 0, 10, 10) ON CONFLICT DO NOTHING`);
    await db.query(`INSERT INTO seats (sector_id, row_label, seat_label, grid_row, grid_col)
      SELECT 'A', (r + 1)::text, (c + 1)::text, r, c FROM generate_series(0, 1) r, generate_series(0, 9) c
      UNION ALL SELECT 'B', '1', (c + 1)::text, 0, c FROM generate_series(0, 4) c ON CONFLICT DO NOTHING`);
  }

  async function match(opts: { status?: MatchStatus; kickoff?: string | null; away?: string } = {}) {
    await stadium();
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO matches (competition, home_team, away_team, venue, kickoff_at, status)
       VALUES ('Premyer Liqa', 'Kəpəz', $1, 'Gəncə stadionu', $2::timestamptz, $3) RETURNING id`,
      [
        opts.away ?? "Qarabağ",
        opts.kickoff === undefined ? new Date(Date.now() + 5 * 864e5) : opts.kickoff,
        opts.status ?? "on_sale",
      ],
    );
    const id = rows[0]!.id;
    await db.query(
      `INSERT INTO match_sectors (match_id, sector_id, price_qepik, is_open)
      VALUES ($1, 'A', 300, true), ($1, 'B', 1000, false)`,
      [id],
    );
    return id;
  }

  async function seatIds(sector: string, count: number, offset = 0) {
    const { rows } = await db.query<{ id: number }>(
      "SELECT id FROM seats WHERE sector_id = $1 ORDER BY id LIMIT $2 OFFSET $3",
      [sector, count, offset],
    );
    assert.equal(rows.length, count);
    return rows.map((r) => r.id);
  }

  async function hold(token: string, matchId: string, ids: number[]) {
    return call<Booking>("POST", "/v1/bookings", { token, body: { matchId, seatIds: ids } });
  }

  /** Books and confirms seats, returning the finished booking. */
  async function buy(token: string, matchId: string, ids: number[]) {
    const held = await hold(token, matchId, ids);
    assert.equal(held.status, 201, held.text);
    const done = await call<Booking>("POST", `/v1/bookings/${held.body.id}/confirm`, { token });
    assert.equal(done.status, 200, done.text);
    return done.body;
  }

  /**
   * Stops every request that writes to `table` halfway through its own work, runs `during`, then lets them go on.
   * Two requests then collide every time, not only when the timing happens to be right.
   */
  async function stuckAt(table: string, during: () => Promise<void>) {
    await db.tx(async (q) => {
      await q.query(`LOCK TABLE ${table} IN SHARE MODE`);
      await during();
    });
  }

  /** True once `count` requests are waiting for each other. False if `request` was answered without waiting. */
  async function waiting(count: number, request: Promise<unknown>): Promise<boolean> {
    let answered = false;
    void request.then(() => (answered = true));
    while (!answered) {
      const { rows } = await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
      );
      if (rows[0]!.n >= count) return true;
    }
    return false;
  }

  return { app, db, config, call, user, match, stadium, seatIds, hold, buy, stuckAt, waiting, uuid: randomUUID };
}

export function countBy<T>(items: T[], key: (item: T) => string | number) {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
}
