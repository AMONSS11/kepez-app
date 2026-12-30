import { randomInt } from "node:crypto";
import type { Booking, BookingStatus, TicketStatus } from "../../../lib/contract.ts";
import type { Config } from "../config.ts";
import { isPgError, PG, type Db, type Queryable } from "../db.ts";
import { AppError, notFound } from "../errors.ts";
import { signTicket } from "../security/ticket-codes.ts";
import { countAttempt } from "./limits.ts";
import { MATCH_COLUMNS, TICKET_IS_LIVE, toMatch, type MatchRow } from "./matches.ts";

// Without 0/O and 1/I, so a reference can be read out over the phone.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newReference = () => "KPZ-" + Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

/** Bookings still waiting for the fan or for money, whose deadline has passed. */
const LAPSED = "b.status IN ('held', 'awaiting_payment') AND b.expires_at <= now()";

async function expire(q: Queryable, bookingIds: string[]) {
  if (!bookingIds.length) return;
  await q.query(
    "UPDATE bookings SET status = 'expired', expires_at = NULL, closed_at = now() WHERE id = ANY($1::uuid[])",
    [bookingIds],
  );
  await q.query("UPDATE tickets SET status = 'void' WHERE booking_id = ANY($1::uuid[])", [bookingIds]);
}

/** Frees any of these seats that are only occupied by a hold that has run out. */
export async function releaseLapsedSeats(q: Queryable, matchId: string, seatIds: number[]) {
  const { rows } = await q.query<{ id: string }>(
    `SELECT b.id FROM bookings b
     WHERE b.match_id = $1 AND ${LAPSED}
       AND EXISTS (SELECT 1 FROM tickets t WHERE t.booking_id = b.id AND t.seat_id = ANY($2::int[]))
     ORDER BY b.id FOR UPDATE`,
    [matchId, seatIds],
  );
  await expire(
    q,
    rows.map((r) => r.id),
  );
}

/** Housekeeping, run every minute. Bookings never depend on it: lapsed holds are ignored everywhere. */
export async function releaseLapsedBookings(db: Db): Promise<number> {
  return db.tx(async (q) => {
    const { rows } = await q.query<{ id: string }>(
      `SELECT b.id FROM bookings b WHERE ${LAPSED} ORDER BY b.id FOR UPDATE SKIP LOCKED`,
    );
    await expire(
      q,
      rows.map((r) => r.id),
    );
    return rows.length;
  });
}

export async function occupiedSeats(q: Queryable, matchId: string, seatIds: number[]): Promise<number[]> {
  const { rows } = await q.query<{ seat_id: number }>(
    `SELECT t.seat_id FROM tickets t JOIN bookings b ON b.id = t.booking_id
     WHERE t.match_id = $1 AND t.seat_id = ANY($2::int[]) AND ${TICKET_IS_LIVE} ORDER BY t.seat_id`,
    [matchId, seatIds],
  );
  return rows.map((r) => r.seat_id);
}

export async function holdSeats(
  db: Db,
  config: Config,
  userId: string,
  matchId: string,
  requested: number[],
): Promise<Booking> {
  // Always in the same order, so two overlapping requests queue up instead of blocking each other.
  const seatIds = [...new Set(requested)].sort((a, b) => a - b);
  if (seatIds.length > config.maxSeatsPerMatch) throw new AppError("seat_limit");
  await countAttempt(db, { key: `hold:${userId}`, max: 40, seconds: 600 });

  for (let attempt = 1; ; attempt++) {
    try {
      const id = await db.tx((q) => insertHold(q, config, userId, matchId, seatIds));
      return await getBooking(db, config, id);
    } catch (e) {
      // Someone else reached the same seat first. The database rule caught it.
      if (isPgError(e, PG.uniqueViolation, "one_live_ticket_per_seat")) {
        const taken = await occupiedSeats(db, matchId, seatIds);
        if (taken.length || attempt >= 4) throw new AppError("seat_taken", { seatIds: taken });
        continue;
      }
      const worthRetrying =
        isPgError(e, PG.uniqueViolation, "bookings_reference_key") ||
        // The club replaced the seat plan in the meantime. The next try finds the seats gone and says so.
        isPgError(e, PG.foreignKeyViolation, "tickets_seat_id_fkey");
      if (!worthRetrying || attempt >= 4) throw e;
    }
  }
}

async function insertHold(
  q: Queryable,
  config: Config,
  userId: string,
  matchId: string,
  seatIds: number[],
): Promise<string> {
  // One fan's requests for one match run one at a time, so the seat limit cannot be raced.
  await q.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`hold:${userId}:${matchId}`]);

  // FOR SHARE: many fans can book at once, but an admin change to the match has to wait its turn.
  const match = await q.query<{ status: string; bookable: boolean }>(
    "SELECT status, (status = 'on_sale' AND (kickoff_at IS NULL OR kickoff_at > now())) AS bookable FROM matches WHERE id = $1 FOR SHARE",
    [matchId],
  );
  if (!match.rows[0] || match.rows[0].status === "draft") throw notFound();
  if (!match.rows[0].bookable) throw new AppError("sales_closed");

  const { rows: seats } = await q.query<{
    id: number;
    price_qepik: number | null;
    is_open: boolean | null;
    blocked: boolean;
  }>(
    `SELECT s.id, ms.price_qepik, ms.is_open, EXISTS (SELECT 1 FROM seat_blocks sb WHERE sb.match_id = $1 AND sb.seat_id = s.id) AS blocked
     FROM seats s LEFT JOIN match_sectors ms ON ms.sector_id = s.sector_id AND ms.match_id = $1
     WHERE s.id = ANY($2::int[]) ORDER BY s.id`,
    [matchId, seatIds],
  );
  const missing = seatIds.filter((id) => !seats.some((s) => s.id === id));
  if (missing.length) throw new AppError("seat_unavailable", { seatIds: missing });
  if (seats.some((s) => !s.is_open)) throw new AppError("sector_closed");
  const blocked = seats.filter((s) => s.blocked).map((s) => s.id);
  if (blocked.length) throw new AppError("seat_unavailable", { seatIds: blocked });

  await releaseLapsedSeats(q, matchId, seatIds);
  const taken = await occupiedSeats(q, matchId, seatIds);
  if (taken.length) throw new AppError("seat_taken", { seatIds: taken });

  const { rows: mine } = await q.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets t JOIN bookings b ON b.id = t.booking_id WHERE b.user_id = $1 AND t.match_id = $2 AND ${TICKET_IS_LIVE}`,
    [userId, matchId],
  );
  if (mine[0]!.n + seatIds.length > config.maxSeatsPerMatch) throw new AppError("seat_limit");

  const total = seats.reduce((sum, s) => sum + s.price_qepik!, 0);
  const { rows: booking } = await q.query<{ id: string }>(
    `INSERT INTO bookings (reference, user_id, match_id, total_qepik, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5)) RETURNING id`,
    [newReference(), userId, matchId, total, config.holdMinutes],
  );
  await q.query(
    `INSERT INTO tickets (booking_id, match_id, seat_id, price_qepik)
     SELECT $1, $2, seat_id, price FROM unnest($3::int[], $4::int[]) AS chosen (seat_id, price) ORDER BY seat_id`,
    [booking[0]!.id, matchId, seats.map((s) => s.id), seats.map((s) => s.price_qepik)],
  );
  return booking[0]!.id;
}

type Locked = { id: string; user_id: string; status: BookingStatus; lapsed: boolean };

export async function lockBooking(q: Queryable, id: string): Promise<Locked> {
  const { rows } = await q.query<Locked>(
    `SELECT b.id, b.user_id, b.status, (${LAPSED}) AS lapsed FROM bookings b WHERE b.id = $1 FOR UPDATE`,
    [id],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

async function lockOwnBooking(q: Queryable, id: string, userId: string) {
  const booking = await lockBooking(q, id);
  if (booking.user_id !== userId) throw notFound();
  return booking;
}

/** Marks a booking paid and makes its tickets usable. */
export async function finishBooking(q: Queryable, id: string, method: "demo" | "cashdesk") {
  await q.query(
    "UPDATE bookings SET status = 'confirmed', payment_method = $2, confirmed_at = now(), expires_at = NULL WHERE id = $1",
    [id, method],
  );
  await q.query("UPDATE tickets SET status = 'valid' WHERE booking_id = $1 AND status = 'held'", [id]);
}

export async function closeBooking(q: Queryable, id: string) {
  await q.query("UPDATE bookings SET status = 'cancelled', expires_at = NULL, closed_at = now() WHERE id = $1", [id]);
  await q.query("UPDATE tickets SET status = 'void' WHERE booking_id = $1", [id]);
}

export async function confirmBooking(db: Db, config: Config, userId: string, id: string): Promise<Booking> {
  await db.tx(async (q) => {
    const booking = await lockOwnBooking(q, id, userId);
    if (booking.status === "expired" || booking.lapsed) throw new AppError("hold_expired");
    if (booking.status === "cancelled") throw new AppError("conflict", { message: "Bu sifariş ləğv edilib." });
    if (booking.status !== "held") return; // Already done: a repeated tap changes nothing.
    if (config.paymentMode === "demo") await finishBooking(q, id, "demo");
    else {
      // Pay before kick-off, or within the cash-desk window, whichever is sooner.
      await q.query(
        `UPDATE bookings b SET status = 'awaiting_payment', expires_at = LEAST(now() + make_interval(hours => $2), m.kickoff_at)
         FROM matches m WHERE m.id = b.match_id AND b.id = $1`,
        [id, config.cashdeskHoldHours],
      );
    }
  });
  return getBooking(db, config, id);
}

export async function cancelOwnBooking(db: Db, config: Config, userId: string, id: string): Promise<Booking> {
  await db.tx(async (q) => {
    const booking = await lockOwnBooking(q, id, userId);
    if (booking.status === "confirmed")
      throw new AppError("conflict", { message: "Ödənilmiş bileti ləğv etmək üçün kluba müraciət edin." });
    if (booking.status === "held" || booking.status === "awaiting_payment") await closeBooking(q, id);
  });
  return getBooking(db, config, id);
}

type BookingRow = MatchRow & {
  booking_id: string;
  reference: string;
  booking_status: BookingStatus;
  lapsed: boolean;
  total_qepik: number;
  expires_at: Date | null;
  booked_at: Date;
  payment_method: string | null;
  ticket_id: string;
  sector_id: string;
  row_label: string;
  seat_label: string;
  price_qepik: number;
  ticket_status: TicketStatus;
  used_at: Date | null;
};

async function loadBookings(q: Queryable, config: Config, where: string, param: string): Promise<Booking[]> {
  const { rows } = await q.query<BookingRow>(
    `SELECT ${MATCH_COLUMNS}, b.id AS booking_id, b.reference, b.status AS booking_status, (${LAPSED}) AS lapsed, b.total_qepik, b.expires_at,
       b.created_at AS booked_at, b.payment_method, t.id AS ticket_id, s.sector_id, s.row_label, s.seat_label, t.price_qepik,
       t.status AS ticket_status, t.used_at
     FROM bookings b JOIN matches m ON m.id = b.match_id JOIN tickets t ON t.booking_id = b.id JOIN seats s ON s.id = t.seat_id
     WHERE ${where} ORDER BY b.created_at DESC, b.id, s.sector_id, s.grid_row, s.grid_col`,
    [param],
  );
  const found = new Map<string, Booking>();
  for (const r of rows) {
    let booking = found.get(r.booking_id);
    if (!booking) {
      booking = {
        id: r.booking_id,
        reference: r.reference,
        match: toMatch(r),
        status: r.lapsed ? "expired" : r.booking_status,
        totalQepik: r.total_qepik,
        expiresAt: r.lapsed ? null : (r.expires_at?.toISOString() ?? null),
        createdAt: r.booked_at.toISOString(),
        isDemo: config.paymentMode === "demo" || r.payment_method === "demo",
        tickets: [],
      };
      found.set(r.booking_id, booking);
    }
    booking.tickets.push({
      id: r.ticket_id,
      sectorId: r.sector_id,
      rowLabel: r.row_label,
      seatLabel: r.seat_label,
      priceQepik: r.price_qepik,
      status: r.lapsed ? "void" : r.ticket_status,
      usedAt: r.used_at?.toISOString() ?? null,
      qr: r.ticket_status === "valid" ? signTicket(r.ticket_id, config.ticketKeys[0]!) : null,
    });
  }
  return [...found.values()];
}

export async function getBooking(q: Queryable, config: Config, id: string, ownerId?: string): Promise<Booking> {
  if (ownerId) {
    const { rows } = await q.query("SELECT 1 FROM bookings WHERE id = $1 AND user_id = $2", [id, ownerId]);
    if (!rows[0]) throw notFound();
  }
  const [booking] = await loadBookings(q, config, "b.id = $1", id);
  if (!booking) throw notFound();
  return booking;
}

export const listOwnBookings = (q: Queryable, config: Config, userId: string) =>
  loadBookings(q, config, "b.user_id = $1", userId);
