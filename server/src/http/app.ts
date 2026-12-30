import { randomUUID } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { secureHeaders } from "hono/secure-headers";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import type { ApiErrorBody, BookingStatus, ClubSettings, Permission, User } from "../../../lib/contract.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import { AppError, notFound } from "../errors.ts";
import * as admin from "../services/admin.ts";
import { listAudit } from "../services/audit.ts";
import * as auth from "../services/auth.ts";
import * as bookings from "../services/bookings.ts";
import * as gate from "../services/gate.ts";
import * as matches from "../services/matches.ts";
import * as news from "../services/news.ts";
import * as body from "./schemas.ts";

type Env = { Variables: { requestId: string; user: User; token: string } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads an id from the address. Anything that is not an id cannot exist, so it is a 404. */
function uuidParam(c: Context, name: string): string {
  const value = c.req.param(name) ?? "";
  if (!UUID.test(value)) throw notFound();
  return value;
}

async function read<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let json: unknown;
  try {
    json = JSON.parse(await c.req.text());
  } catch {
    throw new AppError("validation", { status: 400, message: "Sorğu düzgün deyil." });
  }
  const parsed = schema.safeParse(json);
  if (parsed.success) return parsed.data;
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const names = issue.code === "unrecognized_keys" ? issue.keys : [String(issue.path[0] ?? "form")];
    for (const name of names)
      fields[name] ??= issue.code === "unrecognized_keys" ? "Bu sahə qəbul edilmir." : issue.message;
  }
  throw new AppError("validation", { fields });
}

export function createApp({ db, config }: { db: Db; config: Config }) {
  const app = new Hono<Env>();

  const clientIp = (c: Context) => {
    if (config.trustProxy) {
      const forwarded = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim();
      if (forwarded) return forwarded;
    }
    try {
      return getConnInfo(c).remote.address ?? "unknown";
    } catch {
      return "unknown";
    }
  };

  // ---------- Every request ----------

  app.use(async (c, next) => {
    c.set("requestId", randomUUID());
    const started = performance.now();
    await next();
    c.header("X-Request-Id", c.get("requestId"));
    if (config.env !== "test") {
      // The path only: query strings can hold names and emails typed into search.
      console.log(
        JSON.stringify({
          level: "info",
          id: c.get("requestId"),
          method: c.req.method,
          path: c.req.path,
          status: c.res.status,
          ms: Math.round(performance.now() - started),
        }),
      );
    }
  });
  app.use(secureHeaders());
  app.use(
    cors({
      origin: (origin) => (config.corsOrigins.includes(origin) ? origin : null),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowHeaders: ["Authorization", "Content-Type"],
      exposeHeaders: ["Retry-After"],
      maxAge: 600,
    }),
  );
  app.use(
    bodyLimit({
      maxSize: 64 * 1024,
      onError: () => {
        throw new AppError("validation", { status: 413, message: "Sorğu çox böyükdür." });
      },
    }),
  );

  app.onError((e, c) => {
    const err = e instanceof AppError ? e : new AppError("internal");
    if (err !== e)
      console.error(
        JSON.stringify({ level: "error", id: c.get("requestId"), path: c.req.path, error: e.stack ?? String(e) }),
      );
    if (err.details.retryAfter) c.header("Retry-After", String(err.details.retryAfter));
    const out: ApiErrorBody = { error: { code: err.code, message: err.message } };
    if (err.details.fields) out.error.fields = err.details.fields;
    if (err.details.seatIds) out.error.seatIds = err.details.seatIds;
    return c.json(out, err.status as ContentfulStatusCode);
  });
  app.notFound(() => {
    throw notFound();
  });

  const signedIn = createMiddleware<Env>(async (c, next) => {
    const token = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1] ?? "";
    const user = await auth.findSession(db, token);
    if (!user) throw new AppError("unauthenticated");
    c.set("user", user);
    c.set("token", token);
    c.header("Cache-Control", "no-store");
    await next();
  });
  /** Passes when the person holds at least one of these permissions. */
  const can = (...needed: Permission[]) =>
    createMiddleware<Env>(async (c, next) => {
      if (!needed.some((p) => c.get("user").permissions.includes(p))) throw new AppError("forbidden");
      await next();
    });
  const me = (c: Context<Env>) => c.get("user").id;

  // ---------- Public ----------

  app.get("/health", async (c) => {
    await db.query("SELECT 1");
    return c.json({ ok: true });
  });

  const settings: ClubSettings = {
    paymentMode: config.paymentMode,
    holdMinutes: config.holdMinutes,
    maxSeatsPerMatch: config.maxSeatsPerMatch,
  };
  app.get("/v1/settings", (c) => c.json(settings));
  app.get("/v1/matches", async (c) => c.json(await matches.listMatches(db)));
  app.get("/v1/matches/:id", async (c) => c.json(await matches.getMatchDetail(db, uuidParam(c, "id"))));
  app.get("/v1/matches/:id/sectors/:sector", async (c) =>
    c.json(await matches.getSeatMap(db, uuidParam(c, "id"), c.req.param("sector"))),
  );
  app.get("/v1/news", async (c) => c.json(await news.listNews(db)));
  app.get("/v1/news/:slug", async (c) => c.json(await news.getNews(db, c.req.param("slug"))));

  // ---------- Accounts ----------

  app.post("/v1/auth/register", async (c) =>
    c.json(await auth.register(db, config, clientIp(c), await read(c, body.registerBody)), 201),
  );
  app.post("/v1/auth/login", async (c) =>
    c.json(await auth.login(db, config, clientIp(c), await read(c, body.loginBody))),
  );
  app.post("/v1/auth/logout", signedIn, async (c) => {
    await auth.logout(db, c.get("token"));
    return c.body(null, 204);
  });
  app.post("/v1/auth/password", signedIn, async (c) => {
    await auth.changePassword(db, me(c), c.get("token"), await read(c, body.passwordBody));
    return c.body(null, 204);
  });
  app.get("/v1/me", signedIn, (c) => c.json(c.get("user")));
  app.patch("/v1/me", signedIn, async (c) =>
    c.json(await auth.updateProfile(db, me(c), (await read(c, body.profileBody)).fullName)),
  );
  app.delete("/v1/me", signedIn, async (c) => {
    await auth.deleteAccount(db, me(c), (await read(c, body.deleteAccountBody)).password);
    return c.body(null, 204);
  });

  // ---------- A fan's own bookings ----------

  app.use("/v1/bookings/*", signedIn);
  app.get("/v1/bookings", async (c) => c.json(await bookings.listOwnBookings(db, config, me(c))));
  app.post("/v1/bookings", async (c) => {
    const { matchId, seatIds } = await read(c, body.holdBody);
    return c.json(await bookings.holdSeats(db, config, me(c), matchId, seatIds), 201);
  });
  app.get("/v1/bookings/:id", async (c) => c.json(await bookings.getBooking(db, config, uuidParam(c, "id"), me(c))));
  app.post("/v1/bookings/:id/confirm", async (c) =>
    c.json(await bookings.confirmBooking(db, config, me(c), uuidParam(c, "id"))),
  );
  app.post("/v1/bookings/:id/cancel", async (c) =>
    c.json(await bookings.cancelOwnBooking(db, config, me(c), uuidParam(c, "id"))),
  );

  // ---------- Stadium gates ----------

  app.use("/v1/gate/*", signedIn, can("gate.scan"));
  app.post("/v1/gate/scan", async (c) =>
    c.json(await gate.scanTicket(db, config, me(c), await read(c, body.scanBody))),
  );
  app.get("/v1/gate/log", async (c) => {
    const matchId = c.req.query("matchId") ?? "";
    if (!UUID.test(matchId)) throw notFound();
    return c.json(await gate.listScans(db, matchId));
  });

  // ---------- Administration ----------

  app.use("/v1/admin/*", signedIn);
  app.get("/v1/admin/matches", can("matches.manage", "bookings.read"), async (c) =>
    c.json(await matches.listMatches(db, { withDrafts: true })),
  );
  app.post("/v1/admin/matches", can("matches.manage"), async (c) =>
    c.json(await matches.saveMatch(db, me(c), null, await read(c, body.matchBody)), 201),
  );
  app.put("/v1/admin/matches/:id", can("matches.manage"), async (c) =>
    c.json(await matches.saveMatch(db, me(c), uuidParam(c, "id"), await read(c, body.matchBody))),
  );
  app.get("/v1/admin/matches/:id", can("matches.manage"), async (c) =>
    c.json(await matches.getMatchDetail(db, uuidParam(c, "id"), { withDrafts: true })),
  );
  app.get("/v1/admin/matches/:id/sectors/:sector", can("matches.manage"), async (c) =>
    c.json(await matches.getSeatMap(db, uuidParam(c, "id"), c.req.param("sector"), { withDrafts: true })),
  );
  app.put("/v1/admin/matches/:id/sectors/:sector", can("matches.manage"), async (c) =>
    c.json(
      await matches.setSectorOffer(db, me(c), uuidParam(c, "id"), c.req.param("sector"), await read(c, body.offerBody)),
    ),
  );
  app.put("/v1/admin/matches/:id/blocks", can("matches.manage"), async (c) => {
    const { seatIds, blocked } = await read(c, body.blocksBody);
    return c.json({ changed: await admin.setSeatBlocks(db, me(c), uuidParam(c, "id"), seatIds, blocked) });
  });
  app.get("/v1/admin/matches/:id/report", can("reports.read"), async (c) =>
    c.json(await admin.matchReport(db, uuidParam(c, "id"))),
  );
  app.get("/v1/admin/matches/:id/bookings.csv", can("reports.read"), async (c) =>
    c.body(await admin.bookingsCsv(db, uuidParam(c, "id")), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="sifarisler.csv"',
    }),
  );

  app.get("/v1/admin/sectors", can("stadium.manage"), async (c) => c.json(await admin.listSectors(db)));
  app.put("/v1/admin/sectors/:id/plan", can("stadium.manage"), async (c) =>
    c.json({ seatCount: await admin.setSeatPlan(db, me(c), c.req.param("id"), (await read(c, body.planBody)).rows) }),
  );

  app.get("/v1/admin/bookings", can("bookings.read"), async (c) => {
    const { matchId, status, q } = c.req.query();
    if (matchId && !UUID.test(matchId)) throw notFound();
    const known = body.BOOKING_STATUSES.find((s) => s === status) as BookingStatus | undefined;
    return c.json(await admin.listBookings(db, { matchId, status: known, q: q?.trim().slice(0, 100) }));
  });
  app.post("/v1/admin/bookings/:id/pay", can("bookings.pay"), async (c) =>
    c.json(await admin.markPaid(db, me(c), uuidParam(c, "id"))),
  );
  app.post("/v1/admin/bookings/:id/cancel", can("bookings.cancel"), async (c) =>
    c.json(await admin.cancelBooking(db, me(c), uuidParam(c, "id"))),
  );

  app.get("/v1/admin/news", can("news.manage"), async (c) => c.json(await news.listNews(db, { withDrafts: true })));
  app.post("/v1/admin/news", can("news.manage"), async (c) =>
    c.json(await news.createNews(db, me(c), await read(c, body.newsBody)), 201),
  );
  app.put("/v1/admin/news/:id", can("news.manage"), async (c) =>
    c.json(await news.updateNews(db, me(c), uuidParam(c, "id"), await read(c, body.newsBody))),
  );

  app.get("/v1/admin/users", can("users.manage"), async (c) =>
    c.json(await admin.listUsers(db, c.req.query("q")?.trim().slice(0, 100))),
  );
  app.patch("/v1/admin/users/:id", can("users.manage"), async (c) =>
    c.json(await admin.updateUser(db, me(c), uuidParam(c, "id"), await read(c, body.userBody))),
  );
  app.get("/v1/admin/audit", can("users.manage"), async (c) => c.json(await listAudit(db)));

  return app;
}
