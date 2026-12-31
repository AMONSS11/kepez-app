import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { ScanLogEntry, ScanOutcome } from "../../lib/contract.ts";
import { signTicket } from "../src/security/ticket-codes.ts";
import { countBy, startApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof startApi>>;
let steward: Awaited<ReturnType<typeof api.user>>;
before(async () => {
  api = await startApi();
  steward = await api.user("gate", "Nəzarətçi");
});

const scan = (code: string, matchId: string, token = steward.token) =>
  api.call<ScanOutcome>("POST", "/v1/gate/scan", { token, body: { code, matchId, gate: "Qapı 1" } });

async function ticket(match: string, seats = 1) {
  const fan = await api.user("fan", "Rəşad Quliyev");
  const { rows } = await api.db.query<{ id: number }>(
    `SELECT s.id FROM seats s WHERE s.sector_id = 'A' AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.seat_id = s.id AND t.match_id = $1 AND t.status <> 'void') ORDER BY s.id LIMIT $2`,
    [match, seats],
  );
  return {
    fan,
    booking: await api.buy(
      fan.token,
      match,
      rows.map((r) => r.id),
    ),
  };
}

test("only gate staff can check tickets", async () => {
  const match = await api.match();
  const { fan, booking } = await ticket(match);
  const code = booking.tickets[0]!.qr!;
  assert.equal((await api.call("POST", "/v1/gate/scan", { body: { code, matchId: match, gate: "" } })).status, 401);
  assert.equal((await scan(code, match, fan.token)).status, 403);
  assert.equal((await scan(code, match)).body.result, "accepted", "the refused attempts did not use the ticket up");
});

test("a valid ticket opens the gate once and shows the seat", async () => {
  const match = await api.match();
  const { booking } = await ticket(match);
  const t = booking.tickets[0]!;
  const first = await scan(t.qr!, match);
  assert.equal(first.body.result, "accepted");
  assert.deepEqual(first.body.seat, { sectorId: "A", rowLabel: t.rowLabel, seatLabel: t.seatLabel });
  const second = await scan(t.qr!, match);
  assert.equal(second.body.result, "already_used");
  assert.equal(second.body.usedAt, first.body.scannedAt);
});

test("a screenshot shown at 20 gates at the same moment gets one person in", async () => {
  const match = await api.match();
  const { booking } = await ticket(match);
  const replies = await Promise.all(Array.from({ length: 20 }, () => scan(booking.tickets[0]!.qr!, match)));
  assert.deepEqual(
    countBy(replies, (r) => r.body.result),
    { accepted: 1, already_used: 19 },
  );
});

test("each ticket in a group is checked separately", async () => {
  const match = await api.match();
  const { booking } = await ticket(match, 3);
  for (const t of booking.tickets) assert.equal((await scan(t.qr!, match)).body.result, "accepted");
});

test("forged codes, other matches and cancelled tickets are turned away", async () => {
  const [today, other] = [await api.match(), await api.match()];
  const { booking } = await ticket(today);
  const code = booking.tickets[0]!.qr!;
  assert.equal((await scan("KPZ1.forged.code", today)).body.result, "invalid");
  assert.equal((await scan(signTicket(api.uuid(), api.config.ticketKeys[0]!), today)).body.result, "invalid");
  assert.equal((await scan(code, other)).body.result, "wrong_match");
  await api.db.query("UPDATE tickets SET status = 'void' WHERE booking_id = $1", [booking.id]);
  assert.equal((await scan(code, today)).body.result, "cancelled");
});

test("a seat that is only held cannot be used to get in", async () => {
  const [fan, match, ids] = [await api.user(), await api.match(), await api.seatIds("A", 1)];
  const held = await api.hold(fan.token, match, ids);
  const code = signTicket(held.body.tickets[0]!.id, api.config.ticketKeys[0]!);
  assert.equal((await scan(code, match)).body.result, "unpaid");
});

test("no ticket works once the match is cancelled or over", async () => {
  const match = await api.match();
  const { booking } = await ticket(match);
  await api.db.query("UPDATE matches SET status = 'cancelled' WHERE id = $1", [match]);
  assert.equal((await scan(booking.tickets[0]!.qr!, match)).body.result, "match_closed");
  const { rows } = await api.db.query<{ status: string }>("SELECT status FROM tickets WHERE booking_id = $1", [
    booking.id,
  ]);
  assert.equal(rows[0]!.status, "valid");
});

test("every attempt is logged, newest first, and the log cannot be rewritten", async () => {
  const match = await api.match();
  const { booking } = await ticket(match);
  await scan(booking.tickets[0]!.qr!, match);
  await scan(booking.tickets[0]!.qr!, match);
  await scan("rubbish", match);
  const log = await api.call<ScanLogEntry[]>("GET", `/v1/gate/log?matchId=${match}`, { token: steward.token });
  assert.deepEqual(
    log.body.map((e) => e.result),
    ["invalid", "already_used", "accepted"],
  );
  assert.equal(log.body[0]!.gate, "Qapı 1");
  assert.equal(log.body[0]!.scannedBy, "Nəzarətçi");
  await assert.rejects(
    api.db.query("UPDATE ticket_scans SET result = 'accepted' WHERE match_id = $1", [match]),
    /append-only/,
  );
  await assert.rejects(api.db.query("DELETE FROM ticket_scans WHERE match_id = $1", [match]), /append-only/);
});

test("the gate never learns who the ticket belongs to", async () => {
  const match = await api.match();
  const { fan, booking } = await ticket(match);
  const res = await scan(booking.tickets[0]!.qr!, match);
  for (const secret of [fan.email, fan.fullName, fan.id, booking.reference]) {
    assert.ok(!res.text.includes(secret), `scan reply leaks ${secret}`);
    assert.ok(!booking.tickets[0]!.qr!.includes(secret), `QR code leaks ${secret}`);
  }
});
