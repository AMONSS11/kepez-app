import { before, test } from "node:test";
import assert from "node:assert/strict";
import type {
  AdminBooking,
  AuditEntry,
  Booking,
  Match,
  MatchDetail,
  MatchInput,
  MatchReport,
  NewsItem,
  Role,
  SeatMap,
  User,
} from "../../lib/contract.ts";
import { PASSWORD, startApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof startApi>>;
let admin: Awaited<ReturnType<typeof api.user>>;
let manager: typeof admin;
let cashier: typeof admin;
before(async () => {
  api = await startApi();
  admin = await api.user("admin", "Baş Admin");
  manager = await api.user("manager", "Menecer");
  cashier = await api.user("cashier", "Kassir");
});

const input = (over: Partial<MatchInput> = {}): MatchInput => ({
  competition: "Premyer Liqa",
  homeTeam: "Kəpəz",
  awayTeam: "Sabah",
  venue: "Gəncə stadionu",
  kickoffAt: new Date(Date.now() + 9 * 864e5).toISOString(),
  status: "draft",
  homeScore: null,
  awayScore: null,
  notes: "",
  ...over,
});

test("each role reaches exactly what it should", async () => {
  const match = await api.match();
  const fake = api.uuid();
  const tokens: Record<Role, string> = {
    fan: (await api.user()).token,
    gate: (await api.user("gate")).token,
    cashier: cashier.token,
    manager: manager.token,
    admin: admin.token,
  };
  const rules: [string, string, unknown, Role[]][] = [
    ["GET", `/v1/gate/log?matchId=${match}`, undefined, ["gate", "manager", "admin"]],
    ["GET", "/v1/admin/bookings", undefined, ["cashier", "manager", "admin"]],
    ["POST", `/v1/admin/bookings/${fake}/pay`, undefined, ["cashier", "manager", "admin"]],
    ["POST", `/v1/admin/bookings/${fake}/cancel`, undefined, ["manager", "admin"]],
    ["GET", "/v1/admin/matches", undefined, ["cashier", "manager", "admin"]],
    ["POST", "/v1/admin/matches", {}, ["manager", "admin"]],
    ["PUT", `/v1/admin/matches/${fake}`, {}, ["manager", "admin"]],
    ["PUT", `/v1/admin/matches/${fake}/sectors/A`, {}, ["manager", "admin"]],
    ["PUT", `/v1/admin/matches/${fake}/blocks`, {}, ["manager", "admin"]],
    ["GET", `/v1/admin/matches/${match}/report`, undefined, ["manager", "admin"]],
    ["GET", `/v1/admin/matches/${match}/bookings.csv`, undefined, ["manager", "admin"]],
    ["GET", "/v1/admin/sectors", undefined, ["manager", "admin"]],
    ["PUT", "/v1/admin/sectors/C/plan", {}, ["manager", "admin"]],
    ["GET", "/v1/admin/news", undefined, ["manager", "admin"]],
    ["POST", "/v1/admin/news", {}, ["manager", "admin"]],
    ["PUT", `/v1/admin/news/${fake}`, {}, ["manager", "admin"]],
    ["GET", "/v1/admin/users", undefined, ["admin"]],
    ["PATCH", `/v1/admin/users/${fake}`, {}, ["admin"]],
    ["GET", "/v1/admin/audit", undefined, ["admin"]],
  ];
  for (const [method, path, body, allowed] of rules) {
    assert.equal((await api.call(method, path, { body })).status, 401, `${method} ${path} without login`);
    for (const role of Object.keys(tokens) as Role[]) {
      const { status } = await api.call(method, path, { token: tokens[role], body });
      if (allowed.includes(role))
        assert.ok(
          status !== 401 && status !== 403 && status < 500,
          `${role} should reach ${method} ${path}, got ${status}`,
        );
      else assert.equal(status, 403, `${role} should not reach ${method} ${path}`);
    }
  }
});

test("a manager creates a match as a draft and then puts it on sale", async () => {
  await api.stadium();
  const made = await api.call<Match>("POST", "/v1/admin/matches", { token: manager.token, body: input() });
  assert.equal(made.status, 201);
  const id = made.body.id;
  assert.equal((await api.call("GET", `/v1/matches/${id}`)).status, 404);
  await api.call("PUT", `/v1/admin/matches/${id}/sectors/A`, {
    token: manager.token,
    body: { priceQepik: 500, isOpen: true },
  });
  const live = await api.call<Match>("PUT", `/v1/admin/matches/${id}`, {
    token: manager.token,
    body: input({ status: "on_sale" }),
  });
  assert.equal(live.body.isBookable, true);
  assert.equal((await api.call<MatchDetail>("GET", `/v1/matches/${id}`)).body.fromPriceQepik, 500);
});

test("nonsense match details are refused", async () => {
  const bad: Partial<Record<keyof MatchInput, unknown>>[] = [
    { homeTeam: "" },
    { kickoffAt: "tomorrow" },
    { status: "live" },
    { homeScore: 1, awayScore: null },
    { homeScore: -1, awayScore: 0 },
    { homeTeam: "Sabah" },
  ];
  for (const patch of bad) {
    const res = await api.call("POST", "/v1/admin/matches", { token: manager.token, body: { ...input(), ...patch } });
    assert.equal(res.status, 422, JSON.stringify(patch));
  }
});

test("changing a price does not touch bookings already made", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 2)];
  const booking = await api.buy(fan.token, match, [ids[0]!]);
  await api.call("PUT", `/v1/admin/matches/${match}/sectors/A`, {
    token: manager.token,
    body: { priceQepik: 900, isOpen: true },
  });
  const again = await api.call<Booking>("GET", `/v1/bookings/${booking.id}`, { token: fan.token });
  assert.equal(again.body.totalQepik, 300);
  assert.equal((await api.hold(fan.token, match, [ids[1]!])).body.totalQepik, 900);
});

test("seats can be blocked and released, but not ones already sold", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 3)];
  const put = (seatIds: number[], blocked: boolean) =>
    api.call<{ changed: number }>("PUT", `/v1/admin/matches/${match}/blocks`, {
      token: manager.token,
      body: { seatIds, blocked },
    });
  await api.buy(fan.token, match, [ids[0]!]);
  const refused = await put(ids, true);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.error.seatIds, [ids[0]]);
  assert.equal((await put(ids.slice(1), true)).body.changed, 2);
  const states = async () =>
    (await api.call<SeatMap>("GET", `/v1/matches/${match}/sectors/A`)).body.seats.slice(0, 3).map((s) => s.state);
  assert.deepEqual(await states(), ["taken", "blocked", "blocked"]);
  await put(ids.slice(1), false);
  assert.deepEqual(await states(), ["taken", "free", "free"]);
});

test("a seat blocked at the very moment a fan books it ends up one or the other", async () => {
  const match = await api.match();
  const seats = await api.seatIds("A", 20);
  const fans = await Promise.all(seats.map(() => api.user()));
  await Promise.all(
    seats.flatMap((seat, i) => [
      api.hold(fans[i]!.token, match, [seat]),
      api.call("PUT", `/v1/admin/matches/${match}/blocks`, {
        token: manager.token,
        body: { seatIds: [seat], blocked: true },
      }),
    ]),
  );
  const { rows } = await api.db.query(
    "SELECT 1 FROM seat_blocks b JOIN tickets t ON t.seat_id = b.seat_id AND t.match_id = b.match_id AND t.status <> 'void' WHERE b.match_id = $1",
    [match],
  );
  assert.equal(rows.length, 0);
});

test("the club can add its official seat plan to an empty sector", async () => {
  await api.stadium();
  const put = (id: string, rows: unknown) =>
    api.call<{ seatCount: number }>("PUT", `/v1/admin/sectors/${id}/plan`, { token: manager.token, body: { rows } });
  assert.equal((await put("C", ["oo..oo", "oooooo"])).body.seatCount, 10);
  const { rows } = await api.db.query<{ seat_label: string; grid_col: number }>(
    "SELECT seat_label, grid_col FROM seats WHERE sector_id = 'C' AND row_label = '1' ORDER BY grid_col",
  );
  assert.deepEqual(
    rows.map((r) => [r.seat_label, r.grid_col]),
    [
      ["1", 0],
      ["2", 1],
      ["3", 4],
      ["4", 5],
    ],
    "gaps keep their place but do not use up a number",
  );
  assert.equal((await put("C", ["oooo"])).body.seatCount, 4, "an unused plan can be replaced");
  for (const bad of [[], [""], ["...."], ["ooxo"], Array(200).fill("o")])
    assert.equal((await put("C", bad)).status, 422);
  assert.equal((await put("NOPE", ["oo"])).status, 404);
  const fan = await api.user();
  await api.buy(fan.token, await api.match(), await api.seatIds("A", 1));
  assert.equal((await put("A", ["oo"])).error.code, "plan_in_use");
});

test("staff can find a booking and cancel it, which frees the seats", async () => {
  const [fan, match, ids] = [await api.user("fan", "Nigar Həsənova"), await api.match(), await api.seatIds("A", 2)];
  const booking = await api.buy(fan.token, match, ids);
  for (const q of [booking.reference, booking.reference.toLowerCase(), "nigar", fan.email]) {
    const found = await api.call<AdminBooking[]>("GET", `/v1/admin/bookings?q=${encodeURIComponent(q)}`, {
      token: cashier.token,
    });
    assert.deepEqual(
      found.body.map((b) => b.reference),
      [booking.reference],
      q,
    );
  }
  assert.equal(
    (await api.call<AdminBooking[]>("GET", "/v1/admin/bookings?q=%25", { token: cashier.token })).body.length,
    0,
    "% is searched for, not treated as a wildcard",
  );
  const gone = await api.call<AdminBooking>("POST", `/v1/admin/bookings/${booking.id}/cancel`, {
    token: manager.token,
  });
  assert.equal(gone.body.status, "cancelled");
  assert.equal(
    (await api.call<Booking>("GET", `/v1/bookings/${booking.id}`, { token: fan.token })).body.tickets[0]!.qr,
    null,
  );
  await api.buy((await api.user()).token, match, ids);
});

test("a booking cannot be cancelled after someone has entered with it", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const booking = await api.buy(fan.token, match, ids);
  await api.call("POST", "/v1/gate/scan", {
    token: admin.token,
    body: { code: booking.tickets[0]!.qr, matchId: match, gate: "" },
  });
  const res = await api.call("POST", `/v1/admin/bookings/${booking.id}/cancel`, { token: manager.token });
  assert.equal(res.error.code, "conflict");
});

test("the match report adds up", async () => {
  const [a, b, match, ids] = [await api.user(), await api.user(), await api.match(), await api.seatIds("A", 9)];
  const sold = await api.buy(a.token, match, ids.slice(0, 3));
  await api.hold(b.token, match, ids.slice(3, 5));
  await api.call("PUT", `/v1/admin/matches/${match}/blocks`, {
    token: manager.token,
    body: { seatIds: [ids[8]], blocked: true },
  });
  await api.call("POST", "/v1/gate/scan", {
    token: admin.token,
    body: { code: sold.tickets[0]!.qr, matchId: match, gate: "" },
  });
  const { body } = await api.call<MatchReport>("GET", `/v1/admin/matches/${match}/report`, { token: manager.token });
  assert.deepEqual(body.bookings, { confirmed: 1, awaitingPayment: 0, held: 1, cancelled: 0 });
  assert.deepEqual(body.tickets, { sold: 3, used: 1 });
  assert.equal(body.revenueQepik, 900);
  const total = (await api.db.query<{ n: string }>("SELECT count(*) AS n FROM seats WHERE sector_id = 'A'")).rows[0]!.n;
  assert.deepEqual(
    body.sectors.find((s) => s.sectorId === "A"),
    { sectorId: "A", total: Number(total), sold: 3, reserved: 2, blocked: 1, used: 1, revenueQepik: 900 },
  );
});

test("the exported booking list opens safely in a spreadsheet", async () => {
  const [fan, match, ids] = [
    await api.user("fan", '=HYPERLINK("http://evil")'),
    await api.match(),
    await api.seatIds("A", 1),
  ];
  const booking = await api.buy(fan.token, match, ids);
  const res = await api.call("GET", `/v1/admin/matches/${match}/bookings.csv`, { token: manager.token });
  assert.match(res.headers.get("content-type")!, /text\/csv/);
  assert.ok(res.text.includes(booking.reference));
  assert.ok(res.text.includes(`"'=HYPERLINK(""http://evil"")"`), res.text);
});

test("an admin can change roles, and the change takes effect at once", async () => {
  const target = await api.user();
  const patch = (body: unknown, token = admin.token, id = target.id) =>
    api.call<User>("PATCH", `/v1/admin/users/${id}`, { token, body });
  assert.equal((await api.call("GET", "/v1/admin/bookings", { token: target.token })).status, 403);
  assert.equal((await patch({ role: "cashier" })).body.role, "cashier");
  assert.equal((await api.call("GET", "/v1/admin/bookings", { token: target.token })).status, 200);
  assert.equal((await patch({ isActive: false })).body.isActive, false);
  assert.equal((await api.call("GET", "/v1/me", { token: target.token })).status, 401);
  assert.equal((await patch({ role: "owner" })).status, 422);
  assert.equal((await patch({})).status, 422);
});

test("the club can never lock itself out of the admin panel", async () => {
  const patch = (body: unknown) => api.call("PATCH", `/v1/admin/users/${admin.id}`, { token: admin.token, body });
  assert.equal((await patch({ role: "fan" })).error.code, "last_admin");
  assert.equal((await patch({ isActive: false })).error.code, "last_admin");
  // Two admins removing each other at the same time must leave one standing.
  const second = await api.user("admin");
  await Promise.all([
    api.call("PATCH", `/v1/admin/users/${second.id}`, { token: admin.token, body: { role: "fan" } }),
    api.call("PATCH", `/v1/admin/users/${admin.id}`, { token: second.token, body: { role: "fan" } }),
  ]);
  const { rows } = await api.db.query<{ id: string }>("SELECT id FROM users WHERE role = 'admin' AND is_active");
  assert.equal(rows.length, 1);
  await api.db.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);
});

test("news goes public only when published, with a readable address", async () => {
  const body = { title: "Kəpəz Gəncədə üç xal qazandı!", summary: "Qısa", body: "Uzun mətn", status: "draft" };
  const made = await api.call<NewsItem>("POST", "/v1/admin/news", { token: manager.token, body });
  assert.equal(made.status, 201);
  assert.equal(made.body.slug, "kepez-gencede-uc-xal-qazandi");
  assert.equal((await api.call("GET", `/v1/news/${made.body.slug}`)).status, 404);
  await api.call("PUT", `/v1/admin/news/${made.body.id}`, {
    token: manager.token,
    body: { ...body, status: "published" },
  });
  assert.equal((await api.call("GET", `/v1/news/${made.body.slug}`)).status, 200);
  const twin = await api.call<NewsItem>("POST", "/v1/admin/news", { token: manager.token, body });
  assert.equal(twin.body.slug, "kepez-gencede-uc-xal-qazandi-2");
});

test("admin changes are recorded and the record cannot be edited", async () => {
  const made = await api.call<Match>("POST", "/v1/admin/matches", {
    token: manager.token,
    body: input({ awayTeam: "Zirə" }),
  });
  const log = await api.call<AuditEntry[]>("GET", "/v1/admin/audit", { token: admin.token });
  const entry = log.body.find((e) => e.entityId === made.body.id)!;
  assert.deepEqual([entry.action, entry.entity, entry.actor], ["create", "match", "Menecer"]);
  await assert.rejects(api.db.query("DELETE FROM audit_log"), /append-only/);
});

test("with cash-desk payment, tickets stay locked until staff take the money", async () => {
  const club = await startApi({ PAYMENT_MODE: "cashdesk" });
  const [fan, desk, match, ids] = [
    await club.user(),
    await club.user("cashier"),
    await club.match(),
    await club.seatIds("A", 2),
  ];
  const held = await club.hold(fan.token, match, ids);
  const waiting = await club.call<Booking>("POST", `/v1/bookings/${held.body.id}/confirm`, { token: fan.token });
  assert.equal(waiting.body.status, "awaiting_payment");
  assert.ok(waiting.body.tickets.every((t) => t.qr === null && t.status === "held"));
  const hours = (Date.parse(waiting.body.expiresAt!) - Date.now()) / 36e5;
  assert.ok(hours > 23 && hours <= 24.1, `${hours} hours to pay`);
  const paid = await club.call<AdminBooking>("POST", `/v1/admin/bookings/${held.body.id}/pay`, { token: desk.token });
  assert.equal(paid.body.status, "confirmed");
  const mine = await club.call<Booking>("GET", `/v1/bookings/${held.body.id}`, { token: fan.token });
  assert.ok(mine.body.tickets.every((t) => t.status === "valid" && t.qr));
  assert.equal(mine.body.isDemo, false);
  assert.equal(
    (await club.call("POST", `/v1/admin/bookings/${held.body.id}/pay`, { token: desk.token })).error.code,
    "conflict",
    "cannot be paid twice",
  );
});

test("unpaid cash-desk bookings run out and give their seats back", async () => {
  const club = await startApi({ PAYMENT_MODE: "cashdesk" });
  const { releaseLapsedBookings } = await import("../src/services/bookings.ts");
  const [fan, desk, other, match, ids] = [
    await club.user(),
    await club.user("cashier"),
    await club.user(),
    await club.match(),
    await club.seatIds("A", 1),
  ];
  const held = await club.hold(fan.token, match, ids);
  await club.call("POST", `/v1/bookings/${held.body.id}/confirm`, { token: fan.token });
  await club.db.query("UPDATE bookings SET expires_at = now() - interval '1 second' WHERE id = $1", [held.body.id]);
  assert.equal(await releaseLapsedBookings(club.db), 1);
  assert.equal(
    (await club.call("POST", `/v1/admin/bookings/${held.body.id}/pay`, { token: desk.token })).error.code,
    "hold_expired",
  );
  assert.equal((await club.hold(other.token, match, ids)).status, 201);
});

test("applying the database setup twice is harmless", async () => {
  const { migrate } = await import("../src/migrate.ts");
  assert.deepEqual(await migrate(api.db), []);
  assert.ok(PASSWORD.length >= 8);
});
