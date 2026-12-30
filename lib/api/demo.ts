// Demo mode: the whole ticketing flow inside the app, with sample data and no server.
// It follows the same rules as the live server; tests/api-contract.ts checks both.
import { demoMatches, DEMO_NEWS, repeatableRandom } from "../demo-data.ts";
import { LAYOUTS, planSeats, SECTORS, TIERS, type PlanSeat } from "../stadium.ts";
import type {
  AdminBooking,
  AuditEntry,
  Booking,
  BookingStatus,
  ErrorCode,
  Match,
  MatchDetail,
  MatchInput,
  NewsItem,
  Permission,
  Role,
  ScanLogEntry,
  ScanOutcome,
  ScanResult,
  SeatMap,
  SectorOffer,
  Session,
  Ticket,
  TicketStatus,
  User,
} from "../contract.ts";
import { ApiError, type Api, type TokenSource } from "./types.ts";

const SETTINGS = { paymentMode: "demo", holdMinutes: 10, maxSeatsPerMatch: 6 } as const;
const STORAGE_KEY = "kepez.demo";
const DATA_VERSION = 1;

const STAFF: Permission[] = [
  "gate.scan",
  "bookings.read",
  "bookings.pay",
  "bookings.cancel",
  "matches.manage",
  "stadium.manage",
  "news.manage",
  "reports.read",
];
const PERMISSIONS: Record<Role, Permission[]> = {
  fan: [],
  gate: ["gate.scan"],
  cashier: ["bookings.read", "bookings.pay"],
  manager: STAFF,
  admin: [...STAFF, "users.manage"],
};

export const DEMO_ACCOUNTS: { role: Role; email: string; fullName: string }[] = [
  { role: "fan", email: "azarkes@demo.az", fullName: "Demo Azarkeş" },
  { role: "gate", email: "qapi@demo.az", fullName: "Demo Nəzarətçi" },
  { role: "cashier", email: "kassa@demo.az", fullName: "Demo Kassir" },
  { role: "manager", email: "menecer@demo.az", fullName: "Demo Menecer" },
  { role: "admin", email: "admin@demo.az", fullName: "Demo Admin" },
];

// ---------- Saved data ----------

type StoredUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  deletedAt?: string;
};
type StoredMatch = MatchInput & {
  id: string;
  offers: Record<string, { priceQepik: number; isOpen: boolean }>;
  blocks: number[];
};
type StoredTicket = { id: string; seatId: number; priceQepik: number; status: TicketStatus; usedAt: string | null };
type StoredBooking = {
  id: string;
  reference: string;
  userId: string;
  matchId: string;
  status: BookingStatus;
  totalQepik: number;
  expiresAt: number | null;
  createdAt: string;
  tickets: StoredTicket[];
};
type Data = {
  version: number;
  validUntil: number;
  users: StoredUser[];
  sessions: Record<string, string>;
  matches: StoredMatch[];
  plans: Record<string, string[]>;
  bookings: StoredBooking[];
  news: NewsItem[];
  scans: ScanLogEntry[];
  audit: AuditEntry[];
  nextId: number;
};

export type SimpleStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function memoryStorage(): SimpleStorage & { dump(): Map<string, string> } {
  const values = new Map<string, string>();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => void values.set(k, v),
    removeItem: (k) => void values.delete(k),
    dump: () => values,
  };
}

/** A phone's saved login for one of the ready-made demo accounts. */
export const demoToken = (role: Role) => `demo-${role}`;

function newId(): string {
  // crypto.randomUUID is missing when the page is opened from a plain file.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  return [...b]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const reference = (random: () => number) =>
  "KPZ-" + Array.from({ length: 6 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join("");

// Seat ids are the sector's place in the list × 10 000, plus the seat's place in its plan.
const seatId = (sectorId: string, index: number) =>
  (SECTORS.findIndex((s) => s.id === sectorId) + 1) * 10_000 + index + 1;

function seed(now: number): Data {
  const at = new Date(now).toISOString();
  const users = DEMO_ACCOUNTS.map((a) => ({
    id: newId(),
    email: a.email,
    fullName: a.fullName,
    role: a.role,
    isActive: true,
    createdAt: at,
  }));
  const offers = Object.fromEntries(
    SECTORS.map((s) => [s.id, { priceQepik: TIERS[s.t][0] * 100, isOpen: s.t !== "n" }]),
  );
  const matches: StoredMatch[] = demoMatches(now).map((m) => ({
    ...m,
    id: newId(),
    offers: structuredClone(offers),
    blocks: [],
  }));
  const data: Data = {
    version: DATA_VERSION,
    validUntil: Date.parse(matches[0]!.kickoffAt!),
    users,
    sessions: Object.fromEntries(users.map((u) => [demoToken(u.role), u.id])),
    matches,
    plans: structuredClone(LAYOUTS),
    bookings: [],
    news: DEMO_NEWS.map((n, i) => ({
      ...n,
      id: newId(),
      slug: slugify(n.title),
      publishedAt: new Date(now - i * 26 * 36e5 - 36e5).toISOString(),
    })),
    scans: [],
    audit: [],
    nextId: 1,
  };

  // Other people's bookings, so the seat maps and reports are not empty.
  const random = repeatableRandom(1959);
  matches
    .filter((m) => m.status === "on_sale")
    .forEach((match, order) => {
      for (const sectorId of Object.keys(LAYOUTS)) {
        const count = planSeats(LAYOUTS[sectorId]!).length;
        const taken = new Set<number>();
        for (let i = 0; i < (order ? 14 : 42); i++) {
          const size = 1 + Math.floor(random() * 4),
            start = Math.floor(random() * (count - size));
          const picks = Array.from({ length: size }, (_, k) => start + k);
          if (picks.some((p) => taken.has(p))) continue;
          picks.forEach((p) => taken.add(p));
          const price = offers[sectorId]!.priceQepik;
          data.bookings.push({
            id: newId(),
            reference: reference(random),
            userId: users[0]!.id + "-other",
            matchId: match.id,
            status: "confirmed",
            totalQepik: price * size,
            expiresAt: null,
            createdAt: new Date(now - Math.floor(random() * 5 * 864e5)).toISOString(),
            tickets: picks.map((p) => ({
              id: newId(),
              seatId: seatId(sectorId, p),
              priceQepik: price,
              status: "valid" as const,
              usedAt: null,
            })),
          });
        }
      }
    });
  return data;
}

const PLAIN_LETTERS: Record<string, string> = { ə: "e", ğ: "g", ı: "i", ö: "o", ş: "s", ç: "c", ü: "u" };
function slugify(title: string): string {
  const plain = title
    .replaceAll("İ", "i")
    .replaceAll("I", "ı")
    .toLowerCase()
    .replace(/[əğıöşçü]/g, (c) => PLAIN_LETTERS[c]!);
  return plain.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "xeber";
}

// ---------- Refusals, in the same words as the server ----------

const MESSAGES: Partial<Record<ErrorCode, string>> = {
  validation: "Məlumatları yoxlayın.",
  unauthenticated: "Davam etmək üçün hesabınıza daxil olun.",
  forbidden: "Bu bölməyə icazəniz yoxdur.",
  not_found: "Tapılmadı.",
  seat_taken: "Seçdiyiniz yerlərdən biri artıq tutulub.",
  seat_unavailable: "Seçdiyiniz yerlərdən biri satışda deyil.",
  sector_closed: "Bu sektor satışda deyil.",
  sales_closed: "Bu oyuna bilet satışı bağlıdır.",
  seat_limit: "Bir oyun üçün icazə verilən yer sayını keçdiniz.",
  hold_expired: "Yerlərin saxlanma vaxtı bitib. Yerləri yenidən seçin.",
  email_taken: "Bu e-poçt artıq qeydiyyatdan keçib.",
  bad_credentials: "Bu e-poçt ilə demo hesab yoxdur.",
  account_disabled: "Hesab deaktiv edilib. Kluba müraciət edin.",
  plan_in_use: "Bu sektora bilet satılıb, oturacaq planını dəyişmək olmaz.",
  last_admin: "Klubda ən azı bir aktiv admin qalmalıdır.",
  conflict: "Bu əməliyyat indiki vəziyyətdə mümkün deyil.",
};
const refuse = (
  code: ErrorCode,
  extra: { message?: string; fields?: Record<string, string>; seatIds?: number[] } = {},
) => new ApiError(code, extra.message ?? MESSAGES[code] ?? "Xəta baş verdi.", extra);
const invalid = (fields: Record<string, string>) => refuse("validation", { fields });
const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

// ---------- The API ----------

type Options = {
  storage: SimpleStorage;
  token: TokenSource;
  now?: () => number;
  /** Called when the saved login no longer exists. */ onExpired?: () => void;
};

export function createDemoApi({ storage, token, now = Date.now, onExpired }: Options): Api {
  let fallback: Data | null = null; // Used when the browser refuses to store anything.

  function load(): Data {
    let data = fallback;
    if (!data) {
      try {
        const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null") as Data | null;
        if (saved?.version === DATA_VERSION) data = saved;
      } catch {
        /* damaged or blocked: start over below */
      }
    }
    // Once the first sample match has been played the demo starts over with new dates.
    if (!data || data.validUntil <= now()) {
      data = seed(now());
      save(data);
    }
    return data;
  }
  function save(data: Data) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(data));
      fallback = null;
    } catch {
      fallback = data;
    }
  }
  /** Runs one request against the saved data. Nothing is kept when it is refused. */
  async function run<T>(work: (d: Data) => T): Promise<T> {
    const data = load();
    const result = work(data);
    save(data);
    return structuredClone(result);
  }

  const toUser = (u: StoredUser): User => ({ ...u, permissions: PERMISSIONS[u.role] });
  function person(d: Data): StoredUser {
    const user = d.users.find((u) => u.id === d.sessions[token() ?? ""]);
    if (!user?.isActive) {
      if (token()) onExpired?.();
      throw refuse("unauthenticated");
    }
    return user;
  }
  function staff(d: Data, ...needed: Permission[]): StoredUser {
    const user = person(d);
    if (!needed.some((p) => PERMISSIONS[user.role].includes(p))) throw refuse("forbidden");
    return user;
  }
  const log = (d: Data, actor: StoredUser, action: string, entity: string, entityId: string) => {
    d.audit.unshift({
      id: String(d.nextId++),
      at: new Date(now()).toISOString(),
      actor: actor.fullName,
      action,
      entity,
      entityId,
    });
    d.audit.length = Math.min(d.audit.length, 100);
  };

  // Matches and seats

  const bookable = (m: StoredMatch) => m.status === "on_sale" && (!m.kickoffAt || Date.parse(m.kickoffAt) > now());
  function toMatch(m: StoredMatch): Match {
    const { offers, blocks: _blocks, ...rest } = m;
    const open = Object.values(offers)
      .filter((o) => o.isOpen)
      .map((o) => o.priceQepik);
    return { ...rest, isBookable: bookable(m), fromPriceQepik: open.length ? Math.min(...open) : null };
  }
  function findMatch(d: Data, id: string, drafts = false): StoredMatch {
    const m = d.matches.find((x) => x.id === id);
    if (!m || (m.status === "draft" && !drafts)) throw refuse("not_found");
    return m;
  }
  const byDate = (a: StoredMatch, b: StoredMatch) => (a.kickoffAt ?? "9999").localeCompare(b.kickoffAt ?? "9999");

  const seatsOf = (d: Data, sectorId: string): (PlanSeat & { id: number; sectorId: string })[] =>
    planSeats(d.plans[sectorId] ?? []).map((s, i) => ({ ...s, id: seatId(sectorId, i), sectorId }));
  function findSeat(d: Data, id: number) {
    const sector = SECTORS[Math.floor(id / 10_000) - 1];
    return sector ? seatsOf(d, sector.id)[(id % 10_000) - 1] : undefined;
  }
  const lapsed = (b: StoredBooking) => b.expiresAt !== null && b.expiresAt <= now();
  function occupied(d: Data, matchId: string): Set<number> {
    const ids = new Set<number>();
    for (const b of d.bookings)
      if (b.matchId === matchId && !lapsed(b)) for (const t of b.tickets) if (t.status !== "void") ids.add(t.seatId);
    return ids;
  }
  function detail(d: Data, m: StoredMatch): MatchDetail {
    const gone = occupied(d, m.id);
    m.blocks.forEach((id) => gone.add(id));
    const sectors: SectorOffer[] = SECTORS.map((s) => {
      const seats = seatsOf(d, s.id),
        offer = m.offers[s.id];
      return {
        sectorId: s.id,
        priceQepik: offer?.priceQepik ?? null,
        isOpen: offer?.isOpen ?? false,
        total: seats.length,
        available: seats.filter((x) => !gone.has(x.id)).length,
      };
    });
    return { ...toMatch(m), sectors };
  }
  function seatMap(d: Data, m: StoredMatch, sectorId: string): SeatMap {
    if (!SECTORS.some((s) => s.id === sectorId)) throw refuse("not_found");
    const taken = occupied(d, m.id),
      offer = m.offers[sectorId];
    return {
      sectorId,
      priceQepik: offer?.priceQepik ?? null,
      isOpen: offer?.isOpen ?? false,
      seats: seatsOf(d, sectorId).map(({ sectorId: _s, ...s }) => ({
        ...s,
        state: taken.has(s.id) ? "taken" : m.blocks.includes(s.id) ? "blocked" : "free",
      })),
    };
  }

  // Bookings

  function toBooking(d: Data, b: StoredBooking): Booking {
    const over = lapsed(b);
    const tickets: Ticket[] = b.tickets.map((t) => {
      const seat = findSeat(d, t.seatId)!;
      return {
        id: t.id,
        sectorId: seat.sectorId,
        rowLabel: seat.rowLabel,
        seatLabel: seat.seatLabel,
        priceQepik: t.priceQepik,
        status: over ? "void" : t.status,
        usedAt: t.usedAt,
        qr: t.status === "valid" ? `DEMO.${t.id}` : null,
      };
    });
    return {
      id: b.id,
      reference: b.reference,
      match: toMatch(findMatch(d, b.matchId, true)),
      status: over ? "expired" : b.status,
      totalQepik: b.totalQepik,
      expiresAt: b.expiresAt !== null && !over ? new Date(b.expiresAt).toISOString() : null,
      createdAt: b.createdAt,
      isDemo: true,
      tickets,
    };
  }
  function ownBooking(d: Data, id: string): StoredBooking {
    const me = person(d);
    const b = d.bookings.find((x) => x.id === id && x.userId === me.id);
    if (!b) throw refuse("not_found");
    return b;
  }
  const close = (b: StoredBooking, status: "cancelled" | "expired") => {
    b.status = status;
    b.expiresAt = null;
    b.tickets.forEach((t) => {
      t.status = "void";
    });
  };
  const nameOf = (d: Data, userId: string) => d.users.find((u) => u.id === userId);
  function toAdminBooking(d: Data, b: StoredBooking): AdminBooking {
    const full = toBooking(d, b),
      user = nameOf(d, b.userId);
    return {
      id: b.id,
      reference: b.reference,
      matchId: b.matchId,
      matchTitle: `${full.match.homeTeam} – ${full.match.awayTeam}`,
      customerName: user?.fullName ?? "Nümunə azarkeş",
      customerEmail: user?.deletedAt ? "" : (user?.email ?? "numune@demo.az"),
      status: full.status,
      totalQepik: b.totalQepik,
      seatCount: b.tickets.length,
      seats: full.tickets.map((t) => `${t.sectorId} ${t.rowLabel}/${t.seatLabel}`).join(", "),
      createdAt: b.createdAt,
    };
  }
  const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);
  function findBookings(d: Data, f: { matchId?: string; status?: string; q?: string }): AdminBooking[] {
    const q = f.q?.trim().toLowerCase();
    return [...d.bookings]
      .sort(newestFirst)
      .filter((b) => !f.matchId || b.matchId === f.matchId)
      .map((b) => toAdminBooking(d, b))
      .filter(
        (b) =>
          (!f.status || b.status === f.status) &&
          (!q || [b.reference, b.customerName, b.customerEmail].some((v) => v.toLowerCase().includes(q))),
      );
  }
  function anyBooking(d: Data, id: string): StoredBooking {
    const b = d.bookings.find((x) => x.id === id);
    if (!b) throw refuse("not_found");
    return b;
  }

  // Accounts

  function open(d: Data, user: StoredUser): Session {
    const t = `demo-${newId()}`;
    d.sessions[t] = user.id;
    return { token: t, expiresAt: new Date(now() + 30 * 864e5).toISOString(), user: toUser(user) };
  }

  const publicNews = (d: Data) =>
    d.news.filter((n) => n.status === "published").sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!));

  return {
    mode: "demo",
    settings: async () => ({ ...SETTINGS }),
    matches: () =>
      run((d) =>
        d.matches
          .filter((m) => m.status !== "draft")
          .sort(byDate)
          .map(toMatch),
      ),
    match: (id) => run((d) => detail(d, findMatch(d, id))),
    seatMap: (matchId, sectorId) => run((d) => seatMap(d, findMatch(d, matchId), sectorId)),
    news: () => run(publicNews),
    newsItem: (slug) =>
      run((d) => {
        const item = publicNews(d).find((n) => n.slug === slug);
        if (!item) throw refuse("not_found");
        return item;
      }),

    register: (input) =>
      run((d) => {
        const email = input.email.trim().toLowerCase(),
          fullName = tidy(input.fullName);
        const fields: Record<string, string> = {};
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "E-poçt ünvanını düzgün yazın.";
        if (input.password.length < 8) fields.password = "Parol ən azı 8 simvol olmalıdır.";
        if (fullName.length < 2) fields.fullName = "Ad və soyadınızı yazın.";
        if (Object.keys(fields).length) throw invalid(fields);
        if (d.users.some((u) => u.email === email))
          throw refuse("email_taken", { fields: { email: MESSAGES.email_taken! } });
        const user: StoredUser = {
          id: newId(),
          email,
          fullName,
          role: "fan",
          isActive: true,
          createdAt: new Date(now()).toISOString(),
        };
        d.users.push(user);
        return open(d, user);
      }),
    login: (input) =>
      run((d) => {
        const email = input.email.trim().toLowerCase();
        const user = d.users.find((u) => u.email === email);
        if (!user && DEMO_ACCOUNTS.some((a) => a.email === email))
          throw refuse("account_disabled", {
            message: "Bu demo hesabı silmisiniz. Demonu “Sıfırla” düyməsi ilə yenidən başladın.",
          });
        if (!user) throw refuse("bad_credentials");
        if (!user.isActive) throw refuse("account_disabled");
        return open(d, user);
      }),
    logout: () =>
      run((d) => {
        delete d.sessions[token() ?? ""];
      }),
    me: () => run((d) => toUser(person(d))),
    updateProfile: (fullName) =>
      run((d) => {
        const me = person(d),
          name = tidy(fullName);
        if (name.length < 2) throw invalid({ fullName: "Ad və soyadınızı yazın." });
        me.fullName = name;
        return toUser(me);
      }),
    changePassword: (input) =>
      run((d) => {
        person(d);
        if (input.newPassword.length < 8) throw invalid({ newPassword: "Parol ən azı 8 simvol olmalıdır." });
      }),
    deleteAccount: (password) =>
      run((d) => {
        const me = person(d);
        if (!password) throw invalid({ password: "Parolu yazın." });
        if (me.role !== "fan")
          throw refuse("conflict", {
            message: "Əməkdaş hesabı silinmir. Əvvəlcə admin rolunuzu “Azarkeş” etməlidir.",
          });
        const unpaid = (b: StoredBooking) => b.status === "held" || b.status === "awaiting_payment";
        d.bookings.filter((b) => b.userId === me.id && unpaid(b)).forEach((b) => close(b, "cancelled"));
        for (const [key, userId] of Object.entries(d.sessions)) if (userId === me.id) delete d.sessions[key];
        me.email = `deleted-${me.id}@deleted.invalid`;
        me.fullName = "Silinmiş hesab";
        me.isActive = false;
        me.deletedAt = new Date(now()).toISOString();
      }),

    hold: (matchId, requested) =>
      run((d) => {
        const me = person(d),
          m = findMatch(d, matchId),
          ids = [...new Set(requested)].sort((a, b) => a - b);
        if (!ids.length) throw invalid({ seatIds: "Ən azı bir yer seçin." });
        if (ids.length > SETTINGS.maxSeatsPerMatch) throw refuse("seat_limit");
        if (!bookable(m)) throw refuse("sales_closed");
        const seats = ids.map((id) => findSeat(d, id));
        if (seats.some((s) => !s)) throw refuse("seat_unavailable", { seatIds: ids.filter((_, i) => !seats[i]) });
        if (seats.some((s) => !m.offers[s!.sectorId]?.isOpen)) throw refuse("sector_closed");
        const blocked = ids.filter((id) => m.blocks.includes(id));
        if (blocked.length) throw refuse("seat_unavailable", { seatIds: blocked });
        d.bookings.filter((b) => b.matchId === matchId && lapsed(b)).forEach((b) => close(b, "expired"));
        const gone = occupied(d, matchId),
          taken = ids.filter((id) => gone.has(id));
        if (taken.length) throw refuse("seat_taken", { seatIds: taken });
        const mine = d.bookings
          .filter((b) => b.userId === me.id && b.matchId === matchId)
          .flatMap((b) => b.tickets)
          .filter((t) => t.status !== "void").length;
        if (mine + ids.length > SETTINGS.maxSeatsPerMatch) throw refuse("seat_limit");
        const tickets = seats.map((s): StoredTicket => ({
          id: newId(),
          seatId: s!.id,
          priceQepik: m.offers[s!.sectorId]!.priceQepik,
          status: "held",
          usedAt: null,
        }));
        const booking: StoredBooking = {
          id: newId(),
          reference: reference(Math.random),
          userId: me.id,
          matchId,
          status: "held",
          totalQepik: tickets.reduce((n, t) => n + t.priceQepik, 0),
          expiresAt: now() + SETTINGS.holdMinutes * 60_000,
          createdAt: new Date(now()).toISOString(),
          tickets,
        };
        d.bookings.push(booking);
        return toBooking(d, booking);
      }),
    bookings: () =>
      run((d) => {
        const me = person(d);
        return d.bookings
          .filter((b) => b.userId === me.id)
          .sort(newestFirst)
          .map((b) => toBooking(d, b));
      }),
    booking: (id) => run((d) => toBooking(d, ownBooking(d, id))),
    confirm: (id) =>
      run((d) => {
        const b = ownBooking(d, id);
        if (b.status === "expired" || lapsed(b)) throw refuse("hold_expired");
        if (b.status === "cancelled") throw refuse("conflict", { message: "Bu sifariş ləğv edilib." });
        if (b.status === "held") {
          b.status = "confirmed";
          b.expiresAt = null;
          b.tickets.forEach((t) => {
            t.status = "valid";
          });
        }
        return toBooking(d, b);
      }),
    cancel: (id) =>
      run((d) => {
        const b = ownBooking(d, id);
        if (b.status === "confirmed")
          throw refuse("conflict", { message: "Ödənilmiş bileti ləğv etmək üçün kluba müraciət edin." });
        if (b.status === "held") close(b, "cancelled");
        return toBooking(d, b);
      }),

    scan: ({ code, matchId, gate }) =>
      run((d): ScanOutcome => {
        const steward = staff(d, "gate.scan"),
          m = findMatch(d, matchId),
          at = new Date(now()).toISOString();
        const ticketId = /^DEMO\.(.+)$/.exec(code.trim())?.[1];
        const booking = d.bookings.find((b) => b.tickets.some((t) => t.id === ticketId)),
          ticket = booking?.tickets.find((t) => t.id === ticketId);
        let result: ScanResult = "invalid";
        if (booking && ticket) {
          result =
            booking.matchId !== matchId
              ? "wrong_match"
              : ["cancelled", "finished"].includes(m.status)
                ? "match_closed"
                : ticket.status === "used"
                  ? "already_used"
                  : ticket.status === "held"
                    ? "unpaid"
                    : ticket.status === "void"
                      ? "cancelled"
                      : "accepted";
        }
        const usedAt = result === "already_used" ? ticket!.usedAt : null;
        if (result === "accepted") {
          ticket!.status = "used";
          ticket!.usedAt = at;
        }
        const seat = ticket ? findSeat(d, ticket.seatId)! : null;
        const outcome: ScanOutcome = {
          result,
          scannedAt: at,
          usedAt,
          seat: seat && { sectorId: seat.sectorId, rowLabel: seat.rowLabel, seatLabel: seat.seatLabel },
        };
        d.scans.unshift({ ...outcome, id: String(d.nextId++), matchId, gate, scannedBy: steward.fullName });
        d.scans.length = Math.min(d.scans.length, 300);
        return outcome;
      }),
    scanLog: (matchId) =>
      run((d) => {
        staff(d, "gate.scan");
        return d.scans.filter((s) => s.matchId === matchId).slice(0, 100);
      }),

    admin: {
      matches: () =>
        run((d) => {
          staff(d, "matches.manage", "bookings.read");
          return [...d.matches].sort(byDate).map(toMatch);
        }),
      match: (id) =>
        run((d) => {
          staff(d, "matches.manage");
          return detail(d, findMatch(d, id, true));
        }),
      seatMap: (matchId, sectorId) =>
        run((d) => {
          staff(d, "matches.manage");
          return seatMap(d, findMatch(d, matchId, true), sectorId);
        }),
      saveMatch: (id, raw) =>
        run((d) => {
          const me = staff(d, "matches.manage");
          const input: MatchInput = {
            ...raw,
            homeTeam: tidy(raw.homeTeam),
            awayTeam: tidy(raw.awayTeam),
            competition: tidy(raw.competition),
            venue: tidy(raw.venue),
            notes: raw.notes.trim(),
          };
          const fields: Record<string, string> = {};
          if (!input.homeTeam) fields.homeTeam = "Ev sahibini yazın.";
          if (!input.awayTeam) fields.awayTeam = "Qonaq komandanı yazın.";
          else if (input.homeTeam.toLowerCase() === input.awayTeam.toLowerCase())
            fields.awayTeam = "Komandalar fərqli olmalıdır.";
          if ((input.homeScore === null) !== (input.awayScore === null))
            fields.awayScore = "Hər iki komandanın hesabını yazın.";
          if (Object.keys(fields).length) throw invalid(fields);
          let m: StoredMatch;
          if (id) m = Object.assign(findMatch(d, id, true), input);
          else {
            m = { ...input, id: newId(), offers: {}, blocks: [] };
            d.matches.push(m);
          }
          log(d, me, id ? "update" : "create", "match", m.id);
          return toMatch(m);
        }),
      setOffer: (matchId, sectorId, offer) =>
        run((d) => {
          const me = staff(d, "matches.manage"),
            m = findMatch(d, matchId, true);
          if (!SECTORS.some((s) => s.id === sectorId)) throw refuse("not_found");
          if (!Number.isInteger(offer.priceQepik) || offer.priceQepik < 0)
            throw invalid({ priceQepik: "Qiyməti düzgün yazın." });
          m.offers[sectorId] = offer;
          log(d, me, "price", "sector", `${matchId}/${sectorId}`);
          return detail(d, m).sectors.find((s) => s.sectorId === sectorId)!;
        }),
      setBlocks: (matchId, seatIds, blocked) =>
        run((d) => {
          const me = staff(d, "matches.manage"),
            m = findMatch(d, matchId, true),
            gone = occupied(d, matchId);
          const taken = seatIds.filter((id) => gone.has(id));
          if (blocked && taken.length)
            throw refuse("seat_taken", { seatIds: taken, message: "Bu yerlərdən bəziləri artıq satılıb." });
          const before = new Set(m.blocks),
            after = new Set(m.blocks);
          for (const id of seatIds) if (findSeat(d, id)) blocked ? after.add(id) : after.delete(id);
          m.blocks = [...after];
          log(d, me, blocked ? "block" : "unblock", "seats", matchId);
          return { changed: Math.abs(after.size - before.size) };
        }),
      report: (matchId) =>
        run((d) => {
          staff(d, "reports.read");
          const m = findMatch(d, matchId, true),
            all = d.bookings.filter((b) => b.matchId === matchId),
            live = all.filter((b) => !lapsed(b));
          const count = (s: BookingStatus) => live.filter((b) => b.status === s).length;
          const sectors = SECTORS.map((s) => ({
            sectorId: s.id,
            total: seatsOf(d, s.id).length,
            sold: 0,
            reserved: 0,
            used: 0,
            revenueQepik: 0,
            blocked: m.blocks.filter((id) => findSeat(d, id)?.sectorId === s.id).length,
          }));
          for (const t of live.flatMap((b) => b.tickets)) {
            const row = sectors[Math.floor(t.seatId / 10_000) - 1]!;
            if (t.status === "held") row.reserved++;
            if (t.status === "used") row.used++;
            if (t.status === "valid" || t.status === "used") {
              row.sold++;
              row.revenueQepik += t.priceQepik;
            }
          }
          const sum = (k: "sold" | "used" | "revenueQepik") => sectors.reduce((n, s) => n + s[k], 0);
          return {
            match: toMatch(m),
            bookings: {
              confirmed: count("confirmed"),
              awaitingPayment: count("awaiting_payment"),
              held: count("held"),
              cancelled: count("cancelled"),
            },
            tickets: { sold: sum("sold"), used: sum("used") },
            revenueQepik: sum("revenueQepik"),
            sectors,
          };
        }),
      bookingsCsv: (matchId) =>
        run((d) => {
          staff(d, "reports.read");
          const cell = (v: string | number) =>
            `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)).replaceAll('"', '""')}"`;
          const lines = [
            ["Sifariş", "Tarix", "Ad", "E-poçt", "Vəziyyət", "Yerlər", "Yer sayı", "Məbləğ (AZN)"],
            ...findBookings(d, { matchId }).map((b) => [
              b.reference,
              b.createdAt,
              b.customerName,
              b.customerEmail,
              b.status,
              b.seats,
              b.seatCount,
              (b.totalQepik / 100).toFixed(2),
            ]),
          ];
          return "\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
        }),
      sectors: () =>
        run((d) => {
          staff(d, "stadium.manage");
          return SECTORS.map((s) => ({ id: s.id, tier: s.t, seatCount: seatsOf(d, s.id).length })).sort((a, b) =>
            a.id.localeCompare(b.id),
          );
        }),
      setPlan: (sectorId, rows) =>
        run((d) => {
          const me = staff(d, "stadium.manage"),
            index = SECTORS.findIndex((s) => s.id === sectorId);
          if (index < 0) throw refuse("not_found");
          if (!rows.length || rows.some((r) => !/^[o.]{1,150}$/.test(r)))
            throw invalid({ rows: "Yalnız o (yer) və . (boşluq) işarələrindən istifadə edin." });
          if (!rows.some((r) => r.includes("o"))) throw invalid({ rows: "Planda ən azı bir yer olmalıdır." });
          if (d.bookings.some((b) => b.tickets.some((t) => Math.floor(t.seatId / 10_000) - 1 === index)))
            throw refuse("plan_in_use");
          d.plans[sectorId] = rows;
          d.matches.forEach((m) => {
            m.blocks = m.blocks.filter((id) => Math.floor(id / 10_000) - 1 !== index);
          });
          log(d, me, "plan", "sector", sectorId);
          return { seatCount: seatsOf(d, sectorId).length };
        }),
      bookings: (filter) =>
        run((d) => {
          staff(d, "bookings.read");
          return findBookings(d, filter).slice(0, 100);
        }),
      pay: (id) =>
        run((d): AdminBooking => {
          staff(d, "bookings.pay");
          anyBooking(d, id);
          throw refuse("conflict", { message: "Bu sifariş ödəniş gözləmir." });
        }),
      cancel: (id) =>
        run((d) => {
          const me = staff(d, "bookings.cancel"),
            b = anyBooking(d, id);
          if (b.tickets.some((t) => t.status === "used"))
            throw refuse("conflict", { message: "Bu sifarişin bileti ilə stadiona giriş edilib." });
          if (b.status !== "cancelled" && b.status !== "expired") {
            close(b, "cancelled");
            log(d, me, "cancel", "booking", id);
          }
          return toAdminBooking(d, b);
        }),
      news: () =>
        run((d) => {
          staff(d, "news.manage");
          return [...d.news].sort((a, b) => (b.publishedAt ?? "9999").localeCompare(a.publishedAt ?? "9999"));
        }),
      saveNews: (id, raw) =>
        run((d) => {
          const me = staff(d, "news.manage"),
            title = tidy(raw.title),
            at = new Date(now()).toISOString();
          if (!title) throw invalid({ title: "Başlıq yazın." });
          const input = { title, summary: raw.summary.trim(), body: raw.body.trim(), status: raw.status };
          let item = d.news.find((n) => n.id === id);
          if (id && !item) throw refuse("not_found");
          if (item) Object.assign(item, input);
          else {
            const base = slugify(title);
            let slug = base;
            for (let i = 2; d.news.some((n) => n.slug === slug); i++) slug = `${base}-${i}`;
            item = { ...input, id: newId(), slug, publishedAt: null };
            d.news.push(item);
          }
          if (item.status === "published") item.publishedAt ??= at;
          log(d, me, id ? "update" : "create", "news", item.id);
          return item;
        }),
      users: (q) =>
        run((d) => {
          staff(d, "users.manage");
          const text = q.trim().toLowerCase();
          return d.users
            .filter((u) => !u.deletedAt)
            .filter((u) => !text || u.email.includes(text) || u.fullName.toLowerCase().includes(text))
            .map(toUser);
        }),
      updateUser: (id, change) =>
        run((d) => {
          const me = staff(d, "users.manage"),
            u = d.users.find((x) => x.id === id && !x.deletedAt);
          if (!u) throw refuse("not_found");
          const role = change.role ?? u.role,
            isActive = change.isActive ?? u.isActive;
          const losesAdmin = u.role === "admin" && u.isActive && (role !== "admin" || !isActive);
          if (losesAdmin && !d.users.some((x) => x.id !== id && x.role === "admin" && x.isActive))
            throw refuse("last_admin");
          Object.assign(u, { role, isActive });
          log(d, me, "update", "user", id);
          return toUser(u);
        }),
      audit: () =>
        run((d) => {
          staff(d, "users.manage");
          return d.audit;
        }),
    },
  };
}

/** Throws the demo's saved data away, so the next visit starts from the beginning. */
export function resetDemo(storage: SimpleStorage) {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing was stored */
  }
}
