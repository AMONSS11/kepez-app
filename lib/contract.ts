// The data shapes that travel between the app and the server.
// Types only: the server imports this file with `import type`, so nothing here
// may exist at runtime.

export type Role = "fan" | "gate" | "cashier" | "manager" | "admin";

export type Permission =
  | "gate.scan"
  | "bookings.read"
  | "bookings.pay"
  | "bookings.cancel"
  | "matches.manage"
  | "stadium.manage"
  | "news.manage"
  | "reports.read"
  | "users.manage";

export type User = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  permissions: Permission[];
  createdAt: string;
};

export type Session = { token: string; expiresAt: string; user: User };

/** `demo` issues tickets with no payment. `cashdesk` reserves seats until staff take the money. */
export type PaymentMode = "demo" | "cashdesk";

export type ClubSettings = {
  paymentMode: PaymentMode;
  holdMinutes: number;
  maxSeatsPerMatch: number;
};

export type MatchStatus =
  | "draft"
  | "scheduled"
  | "on_sale"
  | "sales_closed"
  | "finished"
  | "cancelled";

export type Match = {
  id: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  /** ISO time, or null while the date is still to be announced. */
  kickoffAt: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  notes: string;
  /** True when a fan can buy right now: on sale, inside the sales window, not kicked off. */
  isBookable: boolean;
  /** Cheapest open sector in qəpik, or null when nothing is priced. */
  fromPriceQepik: number | null;
};

export type SectorOffer = {
  sectorId: string;
  priceQepik: number | null;
  isOpen: boolean;
  /** Seats that exist in the plan. 0 means the plan has not been added yet. */
  total: number;
  available: number;
};

export type MatchDetail = Match & { sectors: SectorOffer[] };

export type SeatState = "free" | "taken" | "blocked";

export type Seat = {
  id: number;
  rowLabel: string;
  seatLabel: string;
  gridRow: number;
  gridCol: number;
  state: SeatState;
};

export type SeatMap = { sectorId: string; priceQepik: number | null; isOpen: boolean; seats: Seat[] };

export type TicketStatus = "held" | "valid" | "used" | "void";

export type Ticket = {
  id: string;
  sectorId: string;
  rowLabel: string;
  seatLabel: string;
  priceQepik: number;
  status: TicketStatus;
  usedAt: string | null;
  /** Signed code for the gate. Present only while the ticket can still be used. */
  qr: string | null;
};

export type BookingStatus = "held" | "awaiting_payment" | "confirmed" | "cancelled" | "expired";

export type Booking = {
  id: string;
  reference: string;
  match: Match;
  status: BookingStatus;
  totalQepik: number;
  /** When an unpaid booking lets its seats go. Null once confirmed or closed. */
  expiresAt: string | null;
  createdAt: string;
  isDemo: boolean;
  tickets: Ticket[];
};

export type ScanResult =
  | "accepted"
  | "already_used"
  | "wrong_match"
  | "unpaid"
  | "cancelled"
  | "match_closed"
  | "invalid";

export type ScanOutcome = {
  result: ScanResult;
  scannedAt: string;
  seat: { sectorId: string; rowLabel: string; seatLabel: string } | null;
  /** When the ticket was first used, for `already_used`. */
  usedAt: string | null;
};

export type ScanLogEntry = ScanOutcome & { id: string; matchId: string | null; gate: string; scannedBy: string };

export type NewsStatus = "draft" | "published";

export type NewsItem = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  status: NewsStatus;
  publishedAt: string | null;
};

export type SectorReport = {
  sectorId: string;
  total: number;
  sold: number;
  reserved: number;
  blocked: number;
  used: number;
  revenueQepik: number;
};

export type MatchReport = {
  match: Match;
  bookings: { confirmed: number; awaitingPayment: number; held: number; cancelled: number };
  tickets: { sold: number; used: number };
  revenueQepik: number;
  sectors: SectorReport[];
};

export type AdminBooking = {
  id: string;
  reference: string;
  matchId: string;
  matchTitle: string;
  customerName: string;
  customerEmail: string;
  status: BookingStatus;
  totalQepik: number;
  seatCount: number;
  seats: string;
  createdAt: string;
};

export type AuditEntry = {
  id: string;
  at: string;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
};

export type MatchInput = {
  competition: string;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  kickoffAt: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  notes: string;
};

export type NewsInput = { title: string; summary: string; body: string; status: NewsStatus };

export type ErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "seat_taken"
  | "seat_unavailable"
  | "sector_closed"
  | "sales_closed"
  | "seat_limit"
  | "hold_expired"
  | "email_taken"
  | "bad_credentials"
  | "account_disabled"
  | "rate_limited"
  | "plan_in_use"
  | "last_admin"
  | "conflict"
  | "network"
  | "internal";

export type ApiErrorBody = {
  error: { code: ErrorCode; message: string; fields?: Record<string, string>; seatIds?: number[] };
};
