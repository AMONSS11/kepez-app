import type { ScanLogEntry, ScanOutcome, ScanResult } from "../../../lib/contract.ts";
import type { Config } from "../config.ts";
import type { Db, Queryable } from "../db.ts";
import { notFound } from "../errors.ts";
import { readTicketCode } from "../security/ticket-codes.ts";

type SeatRow = { sector_id: string; row_label: string; seat_label: string };
type TicketRow = SeatRow & { match_id: string; status: "held" | "valid" | "used" | "void"; used_at: Date | null };

const seatOf = (r: SeatRow | undefined) =>
  r ? { sectorId: r.sector_id, rowLabel: r.row_label, seatLabel: r.seat_label } : null;

export async function scanTicket(
  db: Db,
  config: Config,
  stewardId: string,
  input: { code: string; matchId: string; gate: string },
): Promise<ScanOutcome> {
  const ticketId = readTicketCode(input.code.trim(), config.ticketKeys);

  return db.tx(async (q) => {
    const match = await q.query<{ status: string }>("SELECT status FROM matches WHERE id = $1", [input.matchId]);
    if (!match.rows[0]) throw notFound();
    const matchOpen = !["draft", "cancelled", "finished"].includes(match.rows[0].status);

    let result: ScanResult = "invalid";
    let ticket: TicketRow | undefined;
    if (ticketId) {
      if (matchOpen) {
        // The check and the "used" mark are one step, so a copied code can only win once.
        const used = await q.query<TicketRow>(
          `UPDATE tickets t SET status = 'used', used_at = now() FROM seats s
           WHERE t.id = $1 AND t.match_id = $2 AND t.status = 'valid' AND s.id = t.seat_id
           RETURNING t.match_id, t.status, t.used_at, s.sector_id, s.row_label, s.seat_label`,
          [ticketId, input.matchId],
        );
        ticket = used.rows[0];
        if (ticket) result = "accepted";
      }
      if (!ticket) {
        const found = await q.query<TicketRow>(
          "SELECT t.match_id, t.status, t.used_at, s.sector_id, s.row_label, s.seat_label FROM tickets t JOIN seats s ON s.id = t.seat_id WHERE t.id = $1",
          [ticketId],
        );
        ticket = found.rows[0];
        if (ticket) {
          result =
            ticket.match_id !== input.matchId
              ? "wrong_match"
              : !matchOpen
                ? "match_closed"
                : ticket.status === "used"
                  ? "already_used"
                  : ticket.status === "held"
                    ? "unpaid"
                    : "cancelled";
        }
      }
    }

    const log = await q.query<{ scanned_at: Date }>(
      "INSERT INTO ticket_scans (ticket_id, match_id, result, gate, scanned_by) VALUES ($1, $2, $3, $4, $5) RETURNING scanned_at",
      [ticket ? ticketId : null, input.matchId, result, input.gate, stewardId],
    );
    return {
      result,
      scannedAt: log.rows[0]!.scanned_at.toISOString(),
      seat: seatOf(ticket),
      usedAt: result === "already_used" ? (ticket?.used_at?.toISOString() ?? null) : null,
    };
  });
}

export async function listScans(q: Queryable, matchId: string): Promise<ScanLogEntry[]> {
  const { rows } = await q.query<
    {
      id: string;
      result: ScanResult;
      scanned_at: Date;
      used_at: Date | null;
      gate: string;
      steward: string;
      match_id: string;
    } & SeatRow
  >(
    `SELECT l.id, l.result, l.scanned_at, l.gate, l.match_id, u.full_name AS steward, t.used_at, s.sector_id, s.row_label, s.seat_label
     FROM ticket_scans l JOIN users u ON u.id = l.scanned_by LEFT JOIN tickets t ON t.id = l.ticket_id LEFT JOIN seats s ON s.id = t.seat_id
     WHERE l.match_id = $1 ORDER BY l.id DESC LIMIT 100`,
    [matchId],
  );
  return rows.map((r) => ({
    id: r.id,
    result: r.result,
    scannedAt: r.scanned_at.toISOString(),
    seat: r.sector_id ? seatOf(r) : null,
    usedAt: r.result === "already_used" ? (r.used_at?.toISOString() ?? null) : null,
    matchId: r.match_id,
    gate: r.gate,
    scannedBy: r.steward,
  }));
}
