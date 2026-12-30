// Two requests that touch the same thing at the same moment. The first is stopped halfway, so they always collide.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { AdminBooking, Booking, ScanOutcome, User } from "../../lib/contract.ts";
import { releaseLapsedBookings } from "../src/services/bookings.ts";
import { startApi, type Reply } from "./helpers.ts";

let api: Awaited<ReturnType<typeof startApi>>;
let fan: Awaited<ReturnType<typeof api.user>>;
let rival: typeof fan;
let manager: typeof fan;
let steward: typeof fan;
before(async () => {
  api = await startApi();
  fan = await api.user();
  rival = await api.user("fan", "Rəşad Quliyev");
  manager = await api.user("manager", "Menecer");
  steward = await api.user("gate", "Nəzarətçi");
});

const block = (match: string, seat: number) =>
  api.call("PUT", `/v1/admin/matches/${match}/blocks`, {
    token: manager.token,
    body: { seatIds: [seat], blocked: true },
  });
const confirm = (id: string) => api.call<Booking>("POST", `/v1/bookings/${id}/confirm`, { token: fan.token });
const booking = async (id: string) => (await api.call<Booking>("GET", `/v1/bookings/${id}`, { token: fan.token })).body;
const scan = (match: string, code: string) =>
  api.call<ScanOutcome>("POST", "/v1/gate/scan", { token: steward.token, body: { matchId: match, code, gate: "1" } });
const cancelAsStaff = (id: string) =>
  api.call<AdminBooking>("POST", `/v1/admin/bookings/${id}/cancel`, { token: manager.token });

/** A held booking whose time runs out one second from now. */
async function lastSecondHold() {
  const [match, [seat]] = [await api.match(), await api.seatIds("A", 1)];
  const { id } = (await api.hold(fan.token, match, [seat!])).body;
  await api.db.query("UPDATE bookings SET expires_at = now() + interval '1 second' WHERE id = $1", [id]);
  const ranOut = async () => {
    const sql = "SELECT 1 FROM bookings WHERE id = $1 AND expires_at <= now()";
    while (!(await api.db.query(sql, [id])).rows[0]) await new Promise((r) => setTimeout(r, 20));
  };
  return { match, seat: seat!, id, ranOut };
}

test("a seat cannot be blocked while a booking for it is being saved", async () => {
  const [match, [seat]] = [await api.match(), await api.seatIds("A", 1)];
  let held!: Promise<Reply<Booking>>;
  let blocked!: Promise<Reply<unknown>>;
  await api.stuckAt("bookings", async () => {
    held = api.hold(fan.token, match, [seat!]);
    assert.ok(await api.waiting(1, held));
    blocked = block(match, seat!);
    assert.ok(await api.waiting(2, blocked), "the block did not wait for the booking");
  });
  assert.equal((await held).status, 201);
  assert.equal((await blocked).error?.code, "seat_taken");
});

test("a booking waits for a seat block that is being saved, then respects it", async () => {
  const [match, [seat]] = [await api.match(), await api.seatIds("A", 1)];
  let held!: Promise<Reply<Booking>>;
  let blocked!: Promise<Reply<unknown>>;
  await api.stuckAt("audit_log", async () => {
    blocked = block(match, seat!);
    assert.ok(await api.waiting(1, blocked));
    held = api.hold(fan.token, match, [seat!]);
    assert.ok(await api.waiting(2, held), "the booking did not wait for the block");
  });
  assert.equal((await blocked).status, 200);
  assert.equal((await held).error?.code, "seat_unavailable");
});

test("a booking confirmed in its last second keeps its seat when someone else wants it", async () => {
  const { match, seat, id, ranOut } = await lastSecondHold();
  let confirmed!: Promise<Reply<Booking>>;
  let second!: Promise<Reply<Booking>>;
  await api.stuckAt("tickets", async () => {
    confirmed = confirm(id);
    assert.ok(await api.waiting(1, confirmed));
    await ranOut();
    second = api.hold(rival.token, match, [seat]);
    assert.ok(await api.waiting(2, second), "the second fan did not wait");
  });
  assert.equal((await confirmed).body.status, "confirmed");
  assert.equal((await second).error?.code, "seat_taken");
  assert.equal((await booking(id)).status, "confirmed");
});

test("the regular clean-up leaves a booking alone while it is being confirmed", async () => {
  const { id, ranOut } = await lastSecondHold();
  let confirmed!: Promise<Reply<Booking>>;
  let released!: Promise<number>;
  await api.stuckAt("tickets", async () => {
    confirmed = confirm(id);
    assert.ok(await api.waiting(1, confirmed));
    await ranOut();
    released = releaseLapsedBookings(api.db);
    assert.equal(await api.waiting(2, released), false, "the clean-up should skip it, not wait");
  });
  assert.equal(await released, 0);
  assert.equal((await confirmed).body.status, "confirmed");
  assert.equal((await booking(id)).status, "confirmed");
});

test("cancelling and confirming at the same moment has one clear result", async () => {
  const [match, seats] = [await api.match(), await api.seatIds("A", 2)];
  const { id } = (await api.hold(fan.token, match, seats)).body;
  let cancelled!: Promise<Reply<Booking>>;
  let confirmed!: Promise<Reply<Booking>>;
  await api.stuckAt("tickets", async () => {
    cancelled = api.call("POST", `/v1/bookings/${id}/cancel`, { token: fan.token });
    assert.ok(await api.waiting(1, cancelled));
    confirmed = confirm(id);
    assert.ok(await api.waiting(2, confirmed), "the confirmation did not wait");
  });
  assert.equal((await cancelled).body.status, "cancelled");
  assert.equal((await confirmed).error?.code, "conflict");
  assert.equal((await booking(id)).status, "cancelled");
});

test("a ticket cannot be cancelled while its owner is walking through the gate", async () => {
  const [match, seats] = [await api.match(), await api.seatIds("A", 1)];
  const bought = await api.buy(fan.token, match, seats);
  let entry!: Promise<Reply<ScanOutcome>>;
  let cancelled!: Promise<Reply<AdminBooking>>;
  await api.stuckAt("ticket_scans", async () => {
    entry = scan(match, bought.tickets[0]!.qr!);
    assert.ok(await api.waiting(1, entry));
    cancelled = cancelAsStaff(bought.id);
    assert.ok(await api.waiting(2, cancelled), "the cancellation did not wait");
  });
  assert.equal((await entry).body.result, "accepted");
  assert.equal((await cancelled).error?.code, "conflict");
  assert.equal((await booking(bought.id)).tickets[0]!.status, "used");
});

test("a ticket that is being cancelled does not open the gate", async () => {
  const [match, seats] = [await api.match(), await api.seatIds("A", 1)];
  const bought = await api.buy(fan.token, match, seats);
  let entry!: Promise<Reply<ScanOutcome>>;
  let cancelled!: Promise<Reply<AdminBooking>>;
  await api.stuckAt("audit_log", async () => {
    cancelled = cancelAsStaff(bought.id);
    assert.ok(await api.waiting(1, cancelled));
    entry = scan(match, bought.tickets[0]!.qr!);
    assert.ok(await api.waiting(2, entry), "the gate did not wait");
  });
  assert.equal((await cancelled).status, 200);
  assert.equal((await entry).body.result, "cancelled");
});

test("a fan whose seat leaves the plan halfway through booking gets a clear answer", async () => {
  const plan = (rows: string[]) =>
    api.call("PUT", "/v1/admin/sectors/C/plan", { token: manager.token, body: { rows } });
  const match = await api.match();
  assert.equal((await plan(["oooo"])).status, 200);
  await api.db.query(
    "INSERT INTO match_sectors (match_id, sector_id, price_qepik, is_open) VALUES ($1, 'C', 500, true)",
    [match],
  );
  const [seat] = await api.seatIds("C", 1);
  let held!: Promise<Reply<Booking>>;
  await api.stuckAt("bookings", async () => {
    held = api.hold(fan.token, match, [seat!]);
    assert.ok(await api.waiting(1, held));
    assert.equal((await plan(["oo", "oo"])).status, 200);
  });
  assert.equal((await held).error?.code, "seat_unavailable");
  assert.deepEqual((await held).error?.seatIds, [seat]);
});

test("two admins removing each other at the same moment leaves one in charge", async () => {
  const [first, second] = [await api.user("admin", "Birinci Admin"), await api.user("admin", "İkinci Admin")];
  const demote = (by: typeof fan, whom: typeof fan) =>
    api.call<User>("PATCH", `/v1/admin/users/${whom.id}`, { token: by.token, body: { role: "fan" } });
  let one!: Promise<Reply<User>>;
  let two!: Promise<Reply<User>>;
  await api.stuckAt("audit_log", async () => {
    one = demote(first, second);
    assert.ok(await api.waiting(1, one));
    two = demote(second, first);
    assert.ok(await api.waiting(2, two), "the second change did not wait");
  });
  assert.equal((await one).status, 200);
  assert.equal((await two).error?.code, "last_admin");
});
