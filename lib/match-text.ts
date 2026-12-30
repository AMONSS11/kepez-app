// How matches and bookings are described in words, in one place.
import { CLUB } from "./club.ts";
import type { BookingStatus, Match, MatchStatus, ScanResult, SectorOffer, Ticket } from "./contract.ts";
import { money } from "./format.ts";

export const versus = (m: Pick<Match, "homeTeam" | "awayTeam">) => `${m.homeTeam} – ${m.awayTeam}`;
export const isHome = (m: Pick<Match, "homeTeam">) => m.homeTeam === CLUB.name;
export const isOver = (m: Match) => m.status === "finished";

export const MATCH_STATUS: Record<MatchStatus, string> = {
  draft: "Qaralama",
  scheduled: "Elan edilib",
  on_sale: "Satışda",
  sales_closed: "Satış bağlanıb",
  finished: "Bitib",
  cancelled: "Ləğv edilib",
};
export const BOOKING_STATUS: Record<BookingStatus, string> = {
  held: "Saxlanılır",
  awaiting_payment: "Ödəniş gözləyir",
  confirmed: "Təsdiqlənib",
  cancelled: "Ləğv edilib",
  expired: "Vaxtı bitib",
};

/** Why a match cannot be bought right now. */
export function saleNote(m: Match): string {
  if (m.status === "cancelled") return "Ləğv edilib";
  if (!isHome(m)) return "Səfər oyunu";
  if (m.status === "scheduled") return "Satış hələ açılmayıb";
  return "Satış bağlanıb";
}

export function sectorNote(o: SectorOffer | undefined): string {
  if (!o || !o.isOpen || o.priceQepik === null) return "Satışda deyil";
  if (!o.total) return "Oturacaq planı hələ əlavə edilməyib";
  return o.available ? `${money(o.priceQepik)}, ${o.available} boş yer` : "Boş yer qalmayıb";
}
export const canPickSeats = (o: SectorOffer | undefined) => Boolean(o?.isOpen && o.available);

export const seatText = (t: Pick<Ticket, "sectorId" | "rowLabel" | "seatLabel">) =>
  `Sektor ${t.sectorId}, sıra ${t.rowLabel}, yer ${t.seatLabel}`;

export const SCAN_TEXT: Record<ScanResult, string> = {
  accepted: "Bilet etibarlıdır",
  already_used: "Bu bilet artıq istifadə olunub",
  wrong_match: "Bu, başqa oyunun biletidir",
  unpaid: "Bilet ödənilməyib",
  cancelled: "Bilet ləğv edilib",
  match_closed: "Bu oyuna giriş bağlıdır",
  invalid: "Kod tanınmadı",
};
