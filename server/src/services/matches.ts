import type {
  Match,
  MatchDetail,
  MatchInput,
  MatchStatus,
  SeatMap,
  SeatState,
  SectorOffer,
} from "../../../lib/contract.ts";
import type { Db, Queryable } from "../db.ts";
import { notFound } from "../errors.ts";
import { audit } from "./audit.ts";

export type MatchRow = {
  id: string;
  competition: string;
  home_team: string;
  away_team: string;
  venue: string;
  kickoff_at: Date | null;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  notes: string;
  is_bookable: boolean;
  from_price: number | null;
};

/** Columns every match query needs, for a table aliased `m`. */
export const MATCH_COLUMNS = `m.id, m.competition, m.home_team, m.away_team, m.venue, m.kickoff_at, m.status, m.home_score, m.away_score, m.notes,
  (m.status = 'on_sale' AND (m.kickoff_at IS NULL OR m.kickoff_at > now())) AS is_bookable,
  (SELECT min(ms.price_qepik) FROM match_sectors ms WHERE ms.match_id = m.id AND ms.is_open) AS from_price`;

/** A ticket `t` of booking `b` that really occupies its seat: not void, and not on a hold that has run out. */
export const TICKET_IS_LIVE = "t.status <> 'void' AND (b.expires_at IS NULL OR b.expires_at > now())";

export const toMatch = (r: MatchRow): Match => ({
  id: r.id,
  competition: r.competition,
  homeTeam: r.home_team,
  awayTeam: r.away_team,
  venue: r.venue,
  kickoffAt: r.kickoff_at?.toISOString() ?? null,
  status: r.status,
  homeScore: r.home_score,
  awayScore: r.away_score,
  notes: r.notes,
  isBookable: r.is_bookable,
  fromPriceQepik: r.from_price,
});

export async function listMatches(q: Queryable, { withDrafts = false } = {}): Promise<Match[]> {
  const { rows } = await q.query<MatchRow>(
    `SELECT ${MATCH_COLUMNS} FROM matches m ${withDrafts ? "" : "WHERE m.status <> 'draft'"} ORDER BY m.kickoff_at NULLS LAST, m.created_at`,
  );
  return rows.map(toMatch);
}

export async function getMatch(q: Queryable, id: string, { withDrafts = false } = {}): Promise<Match> {
  const { rows } = await q.query<MatchRow>(`SELECT ${MATCH_COLUMNS} FROM matches m WHERE m.id = $1`, [id]);
  if (!rows[0] || (rows[0].status === "draft" && !withDrafts)) throw notFound();
  return toMatch(rows[0]);
}

/** Counted per sector in one pass. Every fan opens this when sales start, so it must stay fast for a full stadium. */
async function sectorOffers(q: Queryable, matchId: string): Promise<SectorOffer[]> {
  const { rows } = await q.query<{
    id: string;
    price_qepik: number | null;
    is_open: boolean | null;
    total: number;
    occupied: number;
  }>(
    `WITH plan AS (SELECT sector_id, count(*)::int AS n FROM seats GROUP BY sector_id),
     gone AS (
       SELECT s.sector_id, count(*)::int AS n FROM (
         SELECT t.seat_id FROM tickets t WHERE t.match_id = $1 AND (t.status IN ('valid', 'used')
           OR (t.status = 'held' AND EXISTS (SELECT 1 FROM bookings b WHERE b.id = t.booking_id AND b.expires_at > now())))
         UNION SELECT sb.seat_id FROM seat_blocks sb WHERE sb.match_id = $1
       ) x JOIN seats s ON s.id = x.seat_id GROUP BY s.sector_id
     )
     SELECT sec.id, ms.price_qepik, ms.is_open, coalesce(plan.n, 0) AS total, coalesce(gone.n, 0) AS occupied
     FROM sectors sec LEFT JOIN plan ON plan.sector_id = sec.id LEFT JOIN gone ON gone.sector_id = sec.id
     LEFT JOIN match_sectors ms ON ms.sector_id = sec.id AND ms.match_id = $1 ORDER BY sec.id`,
    [matchId],
  );
  return rows.map((r) => ({
    sectorId: r.id,
    priceQepik: r.price_qepik,
    isOpen: r.is_open ?? false,
    total: r.total,
    available: r.total - r.occupied,
  }));
}

export async function getMatchDetail(q: Queryable, id: string, opts = {}): Promise<MatchDetail> {
  return { ...(await getMatch(q, id, opts)), sectors: await sectorOffers(q, id) };
}

export async function getSeatMap(q: Queryable, matchId: string, sectorId: string, opts = {}): Promise<SeatMap> {
  await getMatch(q, matchId, opts);
  const sector = await q.query<{ price_qepik: number | null; is_open: boolean | null }>(
    "SELECT ms.price_qepik, ms.is_open FROM sectors sec LEFT JOIN match_sectors ms ON ms.sector_id = sec.id AND ms.match_id = $1 WHERE sec.id = $2",
    [matchId, sectorId],
  );
  if (!sector.rows[0]) throw notFound();
  const seats = await q.query<{
    id: number;
    row_label: string;
    seat_label: string;
    grid_row: number;
    grid_col: number;
    state: SeatState;
  }>(
    `SELECT s.id, s.row_label, s.seat_label, s.grid_row, s.grid_col,
       CASE WHEN EXISTS (SELECT 1 FROM tickets t JOIN bookings b ON b.id = t.booking_id WHERE t.match_id = $1 AND t.seat_id = s.id AND ${TICKET_IS_LIVE}) THEN 'taken'
            WHEN EXISTS (SELECT 1 FROM seat_blocks sb WHERE sb.match_id = $1 AND sb.seat_id = s.id) THEN 'blocked'
            ELSE 'free' END AS state
     FROM seats s WHERE s.sector_id = $2 ORDER BY s.grid_row, s.grid_col`,
    [matchId, sectorId],
  );
  return {
    sectorId,
    priceQepik: sector.rows[0].price_qepik,
    isOpen: sector.rows[0].is_open ?? false,
    seats: seats.rows.map((s) => ({
      id: s.id,
      rowLabel: s.row_label,
      seatLabel: s.seat_label,
      gridRow: s.grid_row,
      gridCol: s.grid_col,
      state: s.state,
    })),
  };
}

export async function saveMatch(db: Db, actorId: string, id: string | null, m: MatchInput): Promise<Match> {
  const values = [
    m.competition,
    m.homeTeam,
    m.awayTeam,
    m.venue,
    m.kickoffAt,
    m.status,
    m.homeScore,
    m.awayScore,
    m.notes,
  ];
  const savedId = await db.tx(async (q) => {
    const { rows } = id
      ? await q.query<{ id: string }>(
          `UPDATE matches SET competition = $1, home_team = $2, away_team = $3, venue = $4, kickoff_at = $5::timestamptz,
             status = $6, home_score = $7, away_score = $8, notes = $9, updated_at = now() WHERE id = $10 RETURNING id`,
          [...values, id],
        )
      : await q.query<{ id: string }>(
          `INSERT INTO matches (competition, home_team, away_team, venue, kickoff_at, status, home_score, away_score, notes)
           VALUES ($1, $2, $3, $4, $5::timestamptz, $6, $7, $8, $9) RETURNING id`,
          values,
        );
    if (!rows[0]) throw notFound();
    await audit(q, actorId, id ? "update" : "create", "match", rows[0].id, m);
    return rows[0].id;
  });
  return getMatch(db, savedId, { withDrafts: true });
}

export async function setSectorOffer(
  db: Db,
  actorId: string,
  matchId: string,
  sectorId: string,
  offer: { priceQepik: number; isOpen: boolean },
) {
  await db.tx(async (q) => {
    await lockMatchForAdmin(q, matchId);
    const sector = await q.query("SELECT 1 FROM sectors WHERE id = $1", [sectorId]);
    if (!sector.rows[0]) throw notFound();
    await q.query(
      `INSERT INTO match_sectors (match_id, sector_id, price_qepik, is_open) VALUES ($1, $2, $3, $4)
       ON CONFLICT (match_id, sector_id) DO UPDATE SET price_qepik = excluded.price_qepik, is_open = excluded.is_open`,
      [matchId, sectorId, offer.priceQepik, offer.isOpen],
    );
    await audit(q, actorId, "price", "sector", `${matchId}/${sectorId}`, offer);
  });
  return (await sectorOffers(db, matchId)).find((s) => s.sectorId === sectorId)!;
}

/** Waits for bookings in progress on this match and keeps new ones out until the change is saved. */
export async function lockMatchForAdmin(q: Queryable, matchId: string) {
  const { rows } = await q.query("SELECT 1 FROM matches WHERE id = $1 FOR UPDATE", [matchId]);
  if (!rows[0]) throw notFound();
}
