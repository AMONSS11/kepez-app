import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { Booking, MatchDetail, SeatMap } from "../../lib/contract.ts";
import { countBy, startApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi();
});

const lapse = (id: string) =>
  api.db.query("UPDATE bookings SET expires_at = now() - interval '1 second' WHERE id = $1", [id]);
const confirm = (token: string, id: string) => api.call<Booking>("POST", `/v1/bookings/${id}/confirm`, { token });

test("booking needs an account", async () => {
  const match = await api.match();
  const res = await api.call("POST", "/v1/bookings", { body: { matchId: match, seatIds: await api.seatIds("A", 1) } });
  assert.equal(res.status, 401);
});

test("choosing seats holds them for ten minutes at the server's price", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 2)];
  const res = await api.hold(fan.token, match, ids);
  assert.equal(res.status, 201);
  assert.equal(res.body.status, "held");
  assert.equal(res.body.totalQepik, 600);
  assert.match(res.body.reference, /^KPZ-[A-Z2-9]{6}$/);
  const minutes = (Date.parse(res.body.expiresAt!) - Date.now()) / 60_000;
  assert.ok(minutes > 9 && minutes <= 10.1, `hold lasts ${minutes} minutes`);
  assert.deepEqual(
    res.body.tickets.map((t) => [t.status, t.qr]),
    [
      ["held", null],
      ["held", null],
    ],
  );
});

test("a price sent by the app is refused, not trusted", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const res = await api.call("POST", "/v1/bookings", {
    token: fan.token,
    body: { matchId: match, seatIds: ids, totalQepik: 1 },
  });
  assert.equal(res.status, 422);
});

test("confirming turns the hold into tickets with their own codes", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 3)];
  const done = await api.buy(fan.token, match, ids);
  assert.equal(done.status, "confirmed");
  assert.equal(done.expiresAt, null);
  assert.equal(done.isDemo, true);
  assert.ok(done.tickets.every((t) => t.status === "valid" && t.qr?.startsWith("KPZ1.")));
  assert.equal(new Set(done.tickets.map((t) => t.qr)).size, 3);
});

test("confirming twice changes nothing", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const first = await api.buy(fan.token, match, ids);
  const again = await confirm(fan.token, first.id);
  assert.equal(again.status, 200);
  assert.deepEqual(again.body, first);
});

test("when 30 fans tap the same seat at once, exactly one gets it", async () => {
  const match = await api.match();
  const [seat] = await api.seatIds("A", 1);
  const fans = await Promise.all(Array.from({ length: 30 }, () => api.user()));
  const replies = await Promise.all(fans.map((f) => api.hold(f.token, match, [seat!])));
  assert.deepEqual(
    countBy(replies, (r) => r.status),
    { 201: 1, 409: 29 },
  );
  for (const r of replies.filter((x) => x.status === 409)) {
    assert.equal(r.error.code, "seat_taken");
    assert.deepEqual(r.error.seatIds, [seat]);
  }
  const { rows } = await api.db.query(
    "SELECT 1 FROM tickets WHERE match_id = $1 AND seat_id = $2 AND status <> 'void'",
    [match, seat],
  );
  assert.equal(rows.length, 1);
});

test("overlapping groups are all-or-nothing and no seat is ever sold twice", async () => {
  const match = await api.match();
  const pool = await api.seatIds("A", 12);
  const fans = await Promise.all(Array.from({ length: 24 }, () => api.user()));
  // Each fan wants 4 seats from 12, asked for in a different order.
  const wants = fans.map((_, i) => [0, 3, 5, 8].map((step) => pool[(i * 5 + step) % 12]!).sort(() => (i % 2 ? 1 : -1)));
  const replies = await Promise.all(fans.map((f, i) => api.hold(f.token, match, wants[i]!)));
  assert.ok(
    replies.every((r) => r.status === 201 || r.status === 409),
    JSON.stringify(countBy(replies, (r) => r.status)),
  );
  const winners = replies.filter((r) => r.status === 201);
  assert.ok(winners.length >= 1);
  const { rows } = await api.db.query<{ booking_id: string; seat_id: number }>(
    "SELECT booking_id, seat_id FROM tickets WHERE match_id = $1 AND status <> 'void'",
    [match],
  );
  assert.equal(rows.length, winners.length * 4, "every winner has all four seats and nobody has a partial booking");
  assert.equal(new Set(rows.map((r) => r.seat_id)).size, rows.length, "no seat appears twice");
});

test("the database itself refuses a second live ticket for a seat", async () => {
  const [fan, match, [seat]] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const booking = await api.buy(fan.token, match, [seat!]);
  await assert.rejects(
    api.db.query("INSERT INTO tickets (booking_id, match_id, seat_id, price_qepik) VALUES ($1, $2, $3, 0)", [
      booking.id,
      match,
      seat,
    ]),
    (e: { code?: string; constraint?: string }) => e.code === "23505" && e.constraint === "one_live_ticket_per_seat",
  );
});

test("the same seat can be sold for two different matches", async () => {
  const [fan, seats] = [await api.user(), await api.seatIds("A", 1)];
  await api.buy(fan.token, await api.match(), seats);
  await api.buy(fan.token, await api.match(), seats);
});

test("a fan can have at most six seats per match, across all bookings", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 8)];
  const tooMany = await api.hold(fan.token, match, ids.slice(0, 7));
  assert.equal(tooMany.error.code, "seat_limit");
  await api.buy(fan.token, match, ids.slice(0, 4));
  assert.equal((await api.hold(fan.token, match, ids.slice(4, 7))).error.code, "seat_limit");
  assert.equal((await api.hold(fan.token, match, ids.slice(4, 6))).status, 201);
});

test("sending many requests at once does not get around the seat limit", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 20)];
  await Promise.all(Array.from({ length: 10 }, (_, i) => api.hold(fan.token, match, ids.slice(i * 2, i * 2 + 2))));
  const { rows } = await api.db.query<{ n: string }>(
    "SELECT count(*) AS n FROM tickets t JOIN bookings b ON b.id = t.booking_id WHERE b.user_id = $1 AND t.status <> 'void'",
    [fan.id],
  );
  assert.equal(Number(rows[0]!.n), 6);
});

test("asking for the same seat twice counts once, and asking for none is refused", async () => {
  const [fan, match, [seat]] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const res = await api.hold(fan.token, match, [seat!, seat!, seat!]);
  assert.equal(res.body.tickets.length, 1);
  assert.equal((await api.hold(fan.token, match, [])).status, 422);
});

test("seats that are not for sale are refused with the reason", async () => {
  const fan = await api.user();
  const [open] = await api.seatIds("A", 1);
  const [closed] = await api.seatIds("B", 1);
  const match = await api.match();
  assert.equal((await api.hold(fan.token, match, [closed!])).error.code, "sector_closed");
  assert.equal((await api.hold(fan.token, match, [999_999])).error.code, "seat_unavailable");
  await api.db.query("INSERT INTO seat_blocks (match_id, seat_id) VALUES ($1, $2)", [match, open]);
  assert.equal((await api.hold(fan.token, match, [open!])).error.code, "seat_unavailable");
  for (const status of ["scheduled", "sales_closed", "finished", "cancelled"] as const) {
    assert.equal((await api.hold(fan.token, await api.match({ status }), [open!])).error.code, "sales_closed", status);
  }
  const started = await api.match({ kickoff: new Date(Date.now() - 60_000).toISOString() });
  assert.equal((await api.hold(fan.token, started, [open!])).error.code, "sales_closed");
  assert.equal((await api.hold(fan.token, await api.match({ status: "draft" }), [open!])).status, 404);
  assert.equal((await api.hold(fan.token, api.uuid(), [open!])).status, 404);
});

test("a match whose date is still to be announced can be on sale", async () => {
  const [fan, match, ids] = [await api.user(), await api.match({ kickoff: null }), await api.seatIds("A", 1)];
  assert.equal((await api.hold(fan.token, match, ids)).status, 201);
});

test("when a hold runs out the seat is free again and the late confirm is refused", async () => {
  const [slow, quick, match, ids] = [await api.user(), await api.user(), await api.match(), await api.seatIds("A", 1)];
  const held = await api.hold(slow.token, match, ids);
  await lapse(held.body.id);
  const map = await api.call<SeatMap>("GET", `/v1/matches/${match}/sectors/A`);
  assert.equal(map.body.seats.find((s) => s.id === ids[0])!.state, "free");
  assert.equal((await api.hold(quick.token, match, ids)).status, 201);
  const late = await confirm(slow.token, held.body.id);
  assert.equal(late.status, 409);
  assert.equal(late.error.code, "hold_expired");
});

test("a run-out hold cannot be confirmed even if nobody else took the seat", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const held = await api.hold(fan.token, match, ids);
  await lapse(held.body.id);
  assert.equal((await confirm(fan.token, held.body.id)).error.code, "hold_expired");
  const mine = await api.call<Booking>("GET", `/v1/bookings/${held.body.id}`, { token: fan.token });
  assert.equal(mine.body.status, "expired");
});

test("confirming and running out at the same moment never leaves a half-valid booking", async () => {
  const match = await api.match();
  const seats = await api.seatIds("A", 10);
  const fans = await Promise.all(seats.map(() => api.user()));
  await Promise.all(
    seats.map(async (seat, i) => {
      const held = await api.hold(fans[i]!.token, match, [seat]);
      await api.db.query("UPDATE bookings SET expires_at = now() + interval '15 milliseconds' WHERE id = $1", [
        held.body.id,
      ]);
      const rival = await api.user();
      await Promise.all([
        new Promise((r) => setTimeout(r, 14)).then(() => confirm(fans[i]!.token, held.body.id)),
        new Promise((r) => setTimeout(r, 15)).then(() => api.hold(rival.token, match, [seat])),
      ]);
    }),
  );
  const { rows } = await api.db.query<{ status: string; tickets: string[] }>(
    "SELECT b.status, array_agg(DISTINCT t.status) AS tickets FROM bookings b JOIN tickets t ON t.booking_id = b.id WHERE b.match_id = $1 GROUP BY b.id",
    [match],
  );
  for (const r of rows) {
    const expected = { confirmed: "valid", held: "held", expired: "void" }[r.status];
    assert.deepEqual(r.tickets, [expected], `booking is ${r.status} but its tickets are ${r.tickets}`);
  }
});

test("another fan cannot see, confirm or cancel my booking", async () => {
  const [me, other, match, ids] = [await api.user(), await api.user(), await api.match(), await api.seatIds("A", 1)];
  const held = await api.hold(me.token, match, ids);
  const path = `/v1/bookings/${held.body.id}`;
  assert.equal((await api.call("GET", path, { token: other.token })).status, 404);
  assert.equal((await api.call("POST", `${path}/confirm`, { token: other.token })).status, 404);
  assert.equal((await api.call("POST", `${path}/cancel`, { token: other.token })).status, 404);
  assert.deepEqual((await api.call<Booking[]>("GET", "/v1/bookings", { token: other.token })).body, []);
  assert.equal((await api.call<Booking[]>("GET", "/v1/bookings", { token: me.token })).body.length, 1);
});

test("cancelling a hold frees the seats; paid tickets go through the club", async () => {
  const [fan, other, match, ids] = [await api.user(), await api.user(), await api.match(), await api.seatIds("A", 2)];
  const held = await api.hold(fan.token, match, ids);
  const res = await api.call<Booking>("POST", `/v1/bookings/${held.body.id}/cancel`, { token: fan.token });
  assert.equal(res.body.status, "cancelled");
  const bought = await api.buy(other.token, match, ids);
  const refused = await api.call("POST", `/v1/bookings/${bought.id}/cancel`, { token: other.token });
  assert.equal(refused.status, 409);
  assert.equal(refused.error.code, "conflict");
});

test("availability numbers follow holds, sales and blocks", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 5)];
  const available = async () =>
    (await api.call<MatchDetail>("GET", `/v1/matches/${match}`)).body.sectors.find((s) => s.sectorId === "A")!;
  assert.deepEqual([(await available()).total, (await available()).available], [20, 20]);
  await api.hold(fan.token, match, ids.slice(0, 2));
  await api.db.query("INSERT INTO seat_blocks (match_id, seat_id) VALUES ($1, $2)", [match, ids[4]]);
  assert.equal((await available()).available, 17);
});
