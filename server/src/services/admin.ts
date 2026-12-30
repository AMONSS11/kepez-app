import type { AdminBooking, BookingStatus, MatchReport, Role, SectorReport, User } from "../../../lib/contract.ts";
import type { Db, Queryable } from "../db.ts";
import { isPgError, PG } from "../db.ts";
import { AppError, notFound } from "../errors.ts";
import { audit } from "./audit.ts";
import { toUser, type UserRow } from "./auth.ts";
import { closeBooking, finishBooking, lockBooking, occupiedSeats, releaseLapsedSeats } from "./bookings.ts";
import { getMatch, lockMatchForAdmin, TICKET_IS_LIVE } from "./matches.ts";

/** Makes text safe inside ILIKE, so % and _ are searched for literally. */
const likeText = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

// ---------- Seats ----------

export async function setSeatBlocks(
  db: Db,
  actorId: string,
  matchId: string,
  requested: number[],
  blocked: boolean,
): Promise<number> {
  const seatIds = [...new Set(requested)].sort((a, b) => a - b);
  return db.tx(async (q) => {
    await lockMatchForAdmin(q, matchId);
    let changed: number | null;
    if (blocked) {
      await releaseLapsedSeats(q, matchId, seatIds);
      const taken = await occupiedSeats(q, matchId, seatIds);
      if (taken.length)
        throw new AppError("seat_taken", { seatIds: taken, message: "Bu yerlərdən bəziləri artıq satılıb." });
      ({ rowCount: changed } = await q.query(
        "INSERT INTO seat_blocks (match_id, seat_id, created_by) SELECT $1, id, $3 FROM seats WHERE id = ANY($2::int[]) ON CONFLICT DO NOTHING",
        [matchId, seatIds, actorId],
      ));
    } else {
      ({ rowCount: changed } = await q.query(
        "DELETE FROM seat_blocks WHERE match_id = $1 AND seat_id = ANY($2::int[])",
        [matchId, seatIds],
      ));
    }
    await audit(q, actorId, blocked ? "block" : "unblock", "seats", matchId, { seatIds });
    return changed ?? 0;
  });
}

export async function listSectors(q: Queryable) {
  const { rows } = await q.query<{ id: string; tier: string; seat_count: number }>(
    "SELECT sec.id, sec.tier, count(s.id)::int AS seat_count FROM sectors sec LEFT JOIN seats s ON s.sector_id = sec.id GROUP BY sec.id ORDER BY sec.id",
  );
  return rows.map((r) => ({ id: r.id, tier: r.tier, seatCount: r.seat_count }));
}

/**
 * Replaces a sector's seats from a drawing: one line per row, "o" for a seat and "." for a gap.
 * Gaps keep their place but do not use up a seat number, and an all-gap line is a walkway.
 */
export async function setSeatPlan(db: Db, actorId: string, sectorId: string, rows: string[]): Promise<number> {
  const seats: { row: string; seat: string; gridRow: number; gridCol: number }[] = [];
  let rowNumber = 0;
  rows.forEach((line, gridRow) => {
    if (!line.includes("o")) return;
    rowNumber += 1;
    let seatNumber = 0;
    [...line].forEach((ch, gridCol) => {
      if (ch === "o") seats.push({ row: String(rowNumber), seat: String(++seatNumber), gridRow, gridCol });
    });
  });
  try {
    await db.tx(async (q) => {
      const sector = await q.query("SELECT 1 FROM sectors WHERE id = $1 FOR UPDATE", [sectorId]);
      if (!sector.rows[0]) throw notFound();
      const sold = await q.query(
        "SELECT 1 FROM tickets t JOIN seats s ON s.id = t.seat_id WHERE s.sector_id = $1 LIMIT 1",
        [sectorId],
      );
      if (sold.rows[0]) throw new AppError("plan_in_use");
      await q.query("DELETE FROM seat_blocks WHERE seat_id IN (SELECT id FROM seats WHERE sector_id = $1)", [sectorId]);
      await q.query("DELETE FROM seats WHERE sector_id = $1", [sectorId]);
      await q.query(
        `INSERT INTO seats (sector_id, row_label, seat_label, grid_row, grid_col)
         SELECT $1, r, s, gr, gc FROM unnest($2::text[], $3::text[], $4::int[], $5::int[]) AS plan (r, s, gr, gc) ORDER BY gr, gc`,
        [
          sectorId,
          seats.map((s) => s.row),
          seats.map((s) => s.seat),
          seats.map((s) => s.gridRow),
          seats.map((s) => s.gridCol),
        ],
      );
      await audit(q, actorId, "plan", "sector", sectorId, { seats: seats.length });
    });
  } catch (e) {
    // A fan booked in this sector while the plan was being replaced.
    if (isPgError(e, PG.foreignKeyViolation)) throw new AppError("plan_in_use");
    throw e;
  }
  return seats.length;
}

// ---------- Bookings ----------

type AdminBookingRow = {
  id: string;
  reference: string;
  match_id: string;
  home_team: string;
  away_team: string;
  full_name: string;
  email: string;
  status: BookingStatus;
  total_qepik: number;
  seat_count: number;
  seats: string;
  created_at: Date;
};

const toAdminBooking = (r: AdminBookingRow): AdminBooking => ({
  id: r.id,
  reference: r.reference,
  matchId: r.match_id,
  matchTitle: `${r.home_team} – ${r.away_team}`,
  customerName: r.full_name,
  customerEmail: r.email,
  status: r.status,
  totalQepik: r.total_qepik,
  seatCount: r.seat_count,
  seats: r.seats,
  createdAt: r.created_at.toISOString(),
});

export type BookingFilter = { matchId?: string; status?: BookingStatus; q?: string; id?: string; limit?: number };

export async function listBookings(q: Queryable, f: BookingFilter): Promise<AdminBooking[]> {
  const { rows } = await q.query<AdminBookingRow>(
    `SELECT * FROM (
       SELECT b.id, b.reference, b.match_id, m.home_team, m.away_team, u.full_name, CASE WHEN u.deleted_at IS NULL THEN u.email ELSE '' END AS email, b.total_qepik, b.created_at,
         CASE WHEN b.status IN ('held', 'awaiting_payment') AND b.expires_at <= now() THEN 'expired' ELSE b.status END AS status,
         (SELECT count(*)::int FROM tickets t WHERE t.booking_id = b.id) AS seat_count,
         (SELECT string_agg(s.sector_id || ' ' || s.row_label || '/' || s.seat_label, ', ' ORDER BY s.sector_id, s.grid_row, s.grid_col)
            FROM tickets t JOIN seats s ON s.id = t.seat_id WHERE t.booking_id = b.id) AS seats
       FROM bookings b JOIN matches m ON m.id = b.match_id JOIN users u ON u.id = b.user_id
       WHERE ($1::uuid IS NULL OR b.id = $1) AND ($2::uuid IS NULL OR b.match_id = $2)
         AND ($3::text IS NULL OR b.reference ILIKE $3 OR u.full_name ILIKE $3 OR u.email ILIKE $3)
     ) found WHERE ($4::text IS NULL OR status = $4) ORDER BY created_at DESC, id LIMIT $5`,
    [f.id ?? null, f.matchId ?? null, f.q ? likeText(f.q) : null, f.status ?? null, f.limit ?? 100],
  );
  return rows.map(toAdminBooking);
}

const oneBooking = async (q: Queryable, id: string) => (await listBookings(q, { id }))[0]!;

export async function markPaid(db: Db, actorId: string, id: string): Promise<AdminBooking> {
  await db.tx(async (q) => {
    const booking = await lockBooking(q, id);
    if (booking.status === "expired" || booking.lapsed)
      throw new AppError("hold_expired", { message: "Ödəniş vaxtı bitib, yerlər satışa qaytarılıb." });
    if (booking.status !== "awaiting_payment")
      throw new AppError("conflict", { message: "Bu sifariş ödəniş gözləmir." });
    await finishBooking(q, id, "cashdesk");
    await audit(q, actorId, "pay", "booking", id);
  });
  return oneBooking(db, id);
}

export async function cancelBooking(db: Db, actorId: string, id: string): Promise<AdminBooking> {
  await db.tx(async (q) => {
    const booking = await lockBooking(q, id);
    if (booking.status === "cancelled" || booking.status === "expired") return;
    // Locks the tickets too, so a scan at the gate and a cancellation cannot both succeed.
    const { rows } = await q.query<{ status: string }>("SELECT status FROM tickets WHERE booking_id = $1 FOR UPDATE", [
      id,
    ]);
    if (rows.some((t) => t.status === "used"))
      throw new AppError("conflict", { message: "Bu sifarişin bileti ilə stadiona giriş edilib." });
    await closeBooking(q, id);
    await audit(q, actorId, "cancel", "booking", id);
  });
  return oneBooking(db, id);
}

// ---------- Reports ----------

export async function matchReport(q: Queryable, matchId: string): Promise<MatchReport> {
  const match = await getMatch(q, matchId, { withDrafts: true });
  const { rows: b } = await q.query<{ confirmed: number; awaiting: number; held: number; cancelled: number }>(
    `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
       count(*) FILTER (WHERE status = 'awaiting_payment' AND expires_at > now())::int AS awaiting,
       count(*) FILTER (WHERE status = 'held' AND expires_at > now())::int AS held,
       count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
     FROM bookings WHERE match_id = $1`,
    [matchId],
  );
  const { rows: s } = await q.query<{
    id: string;
    total: number;
    blocked: number;
    sold: number;
    used: number;
    reserved: number;
    revenue: number;
  }>(
    `SELECT sec.id,
       (SELECT count(*)::int FROM seats x WHERE x.sector_id = sec.id) AS total,
       (SELECT count(*)::int FROM seat_blocks sb JOIN seats x ON x.id = sb.seat_id WHERE sb.match_id = $1 AND x.sector_id = sec.id) AS blocked,
       coalesce(l.sold, 0) AS sold, coalesce(l.used, 0) AS used, coalesce(l.reserved, 0) AS reserved, coalesce(l.revenue, 0) AS revenue
     FROM sectors sec LEFT JOIN (
       SELECT x.sector_id, count(*) FILTER (WHERE t.status IN ('valid', 'used'))::int AS sold, count(*) FILTER (WHERE t.status = 'used')::int AS used,
         count(*) FILTER (WHERE t.status = 'held')::int AS reserved, coalesce(sum(t.price_qepik) FILTER (WHERE t.status IN ('valid', 'used')), 0)::int AS revenue
       FROM tickets t JOIN bookings b ON b.id = t.booking_id JOIN seats x ON x.id = t.seat_id WHERE t.match_id = $1 AND ${TICKET_IS_LIVE} GROUP BY x.sector_id
     ) l ON l.sector_id = sec.id ORDER BY sec.id`,
    [matchId],
  );
  const sectors: SectorReport[] = s.map((r) => ({
    sectorId: r.id,
    total: r.total,
    sold: r.sold,
    reserved: r.reserved,
    blocked: r.blocked,
    used: r.used,
    revenueQepik: r.revenue,
  }));
  const sum = (key: "sold" | "used" | "revenueQepik") => sectors.reduce((n, x) => n + x[key], 0);
  return {
    match,
    bookings: {
      confirmed: b[0]!.confirmed,
      awaitingPayment: b[0]!.awaiting,
      held: b[0]!.held,
      cancelled: b[0]!.cancelled,
    },
    tickets: { sold: sum("sold"), used: sum("used") },
    revenueQepik: sum("revenueQepik"),
    sectors,
  };
}

const STATUS_AZ: Record<BookingStatus, string> = {
  held: "Saxlanılıb",
  awaiting_payment: "Ödəniş gözləyir",
  confirmed: "Təsdiqlənib",
  cancelled: "Ləğv edilib",
  expired: "Vaxtı bitib",
};

/** Quotes a value, and stops a name such as =1+1 from running as a formula in Excel. */
function csvCell(value: string | number): string {
  const text = String(value);
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function bookingsCsv(q: Queryable, matchId: string): Promise<string> {
  await getMatch(q, matchId, { withDrafts: true });
  const bookings = await listBookings(q, { matchId, limit: 100_000 });
  const lines = [
    ["Sifariş", "Tarix", "Ad", "E-poçt", "Vəziyyət", "Yerlər", "Yer sayı", "Məbləğ (AZN)"],
    ...bookings.map((b) => [
      b.reference,
      b.createdAt,
      b.customerName,
      b.customerEmail,
      STATUS_AZ[b.status],
      b.seats,
      b.seatCount,
      (b.totalQepik / 100).toFixed(2),
    ]),
  ];
  // The leading mark tells Excel the file is UTF-8, so ə and ş survive.
  return "\uFEFF" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------- People ----------

export async function listUsers(q: Queryable, search?: string): Promise<User[]> {
  const { rows } = await q.query<UserRow>(
    "SELECT * FROM users WHERE deleted_at IS NULL AND ($1::text IS NULL OR email ILIKE $1 OR full_name ILIKE $1) ORDER BY (role = 'fan'), created_at DESC LIMIT 100",
    [search ? likeText(search) : null],
  );
  return rows.map(toUser);
}

export async function updateUser(
  db: Db,
  actorId: string,
  id: string,
  change: { role?: Role; isActive?: boolean },
): Promise<User> {
  return db.tx(async (q) => {
    // Role changes run one at a time, so two admins cannot remove each other.
    await q.query("SELECT pg_advisory_xact_lock(727002)");
    const { rows } = await q.query<UserRow>("SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [
      id,
    ]);
    const before = rows[0];
    if (!before) throw notFound();
    const role = change.role ?? before.role,
      isActive = change.isActive ?? before.is_active;
    if (before.role === "admin" && before.is_active && (role !== "admin" || !isActive)) {
      const others = await q.query("SELECT 1 FROM users WHERE role = 'admin' AND is_active AND id <> $1 LIMIT 1", [id]);
      if (!others.rows[0]) throw new AppError("last_admin");
    }
    const after = await q.query<UserRow>("UPDATE users SET role = $2, is_active = $3 WHERE id = $1 RETURNING *", [
      id,
      role,
      isActive,
    ]);
    if (!isActive) await q.query("DELETE FROM sessions WHERE user_id = $1", [id]);
    await audit(q, actorId, "update", "user", id, change);
    return toUser(after.rows[0]!);
  });
}
