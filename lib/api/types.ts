import type {
  AdminBooking,
  AuditEntry,
  Booking,
  BookingStatus,
  ClubSettings,
  ErrorCode,
  Match,
  MatchDetail,
  MatchInput,
  MatchReport,
  NewsInput,
  NewsItem,
  Role,
  ScanLogEntry,
  ScanOutcome,
  SeatMap,
  SectorOffer,
  Session,
  User,
} from "../contract.ts";

export type SectorSummary = { id: string; tier: string; seatCount: number };
export type BookingFilter = { matchId?: string; status?: BookingStatus | ""; q?: string };

/** Everything the app can ask for. The live server and demo mode both provide exactly this. */
export interface Api {
  readonly mode: "live" | "demo";

  settings(): Promise<ClubSettings>;
  matches(): Promise<Match[]>;
  match(id: string): Promise<MatchDetail>;
  seatMap(matchId: string, sectorId: string): Promise<SeatMap>;
  news(): Promise<NewsItem[]>;
  newsItem(slug: string): Promise<NewsItem>;

  register(input: { email: string; password: string; fullName: string }): Promise<Session>;
  login(input: { email: string; password: string }): Promise<Session>;
  logout(): Promise<void>;
  me(): Promise<User>;
  updateProfile(fullName: string): Promise<User>;
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;
  /** For good. Bought tickets keep working at the gate, but can no longer be opened in the app. */
  deleteAccount(password: string): Promise<void>;

  hold(matchId: string, seatIds: number[]): Promise<Booking>;
  bookings(): Promise<Booking[]>;
  booking(id: string): Promise<Booking>;
  confirm(id: string): Promise<Booking>;
  cancel(id: string): Promise<Booking>;

  scan(input: { code: string; matchId: string; gate: string }): Promise<ScanOutcome>;
  scanLog(matchId: string): Promise<ScanLogEntry[]>;

  admin: {
    matches(): Promise<Match[]>;
    match(id: string): Promise<MatchDetail>;
    seatMap(matchId: string, sectorId: string): Promise<SeatMap>;
    saveMatch(id: string | null, input: MatchInput): Promise<Match>;
    setOffer(matchId: string, sectorId: string, offer: { priceQepik: number; isOpen: boolean }): Promise<SectorOffer>;
    setBlocks(matchId: string, seatIds: number[], blocked: boolean): Promise<{ changed: number }>;
    report(matchId: string): Promise<MatchReport>;
    bookingsCsv(matchId: string): Promise<string>;
    sectors(): Promise<SectorSummary[]>;
    setPlan(sectorId: string, rows: string[]): Promise<{ seatCount: number }>;
    bookings(filter: BookingFilter): Promise<AdminBooking[]>;
    pay(id: string): Promise<AdminBooking>;
    cancel(id: string): Promise<AdminBooking>;
    news(): Promise<NewsItem[]>;
    saveNews(id: string | null, input: NewsInput): Promise<NewsItem>;
    users(q: string): Promise<User[]>;
    updateUser(id: string, change: { role?: Role; isActive?: boolean }): Promise<User>;
    audit(): Promise<AuditEntry[]>;
  };
}

/** A refusal from the server (or demo), with a message ready to show to the person. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly fields: Record<string, string>;
  readonly seatIds: number[];

  constructor(code: ErrorCode, message: string, extra: { fields?: Record<string, string>; seatIds?: number[] } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.fields = extra.fields ?? {};
    this.seatIds = extra.seatIds ?? [];
  }
}

/** Where the login token is kept. The app swaps it when the person logs in or out. */
export type TokenSource = () => string | null;
