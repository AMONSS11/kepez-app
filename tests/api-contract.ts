// One set of expectations for both the live server and demo mode, so the demo
// can never drift away from how the real thing behaves.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Api } from "../lib/api/types.ts";
import type { MatchInput, Role } from "../lib/contract.ts";

export type Backend = {
  /** The app on a phone where someone with this role is logged in. A new fan each time. */
  as(role: Role | "visitor"): Promise<Api>;
  /** Makes a hold run out now. */
  lapse(bookingId: string): Promise<void>;
  /** The password of the accounts that `as` returns. */
  password: string;
};

const code = (expected: string) => (e: unknown) => (assert.equal((e as { code?: string }).code, expected), true);

export function apiContract(label: string, start: () => Promise<Backend>) {
  describe(label, () => {
    let club: Backend;
    let admin: Api;
    let matchId = "",
      other = "";

    const input = (over: Partial<MatchInput> = {}): MatchInput => ({
      competition: "Premyer Liqa",
      homeTeam: "Kəpəz",
      awayTeam: "Zirə",
      venue: "Gəncə stadionu",
      kickoffAt: new Date(Date.now() + 9 * 864e5).toISOString(),
      status: "on_sale",
      homeScore: null,
      awayScore: null,
      notes: "",
      ...over,
    });
    const freeSeats = async (n: number, match = matchId) => {
      const map = await admin.seatMap(match, "S4");
      const free = map.seats
        .filter((s) => s.state === "free")
        .slice(0, n)
        .map((s) => s.id);
      assert.equal(free.length, n);
      return free;
    };
    const buy = async (fan: Api, seats: number[], match = matchId) => fan.confirm((await fan.hold(match, seats)).id);

    before(async () => {
      club = await start();
      admin = await club.as("admin");
      matchId = (await admin.admin.saveMatch(null, input())).id;
      other = (await admin.admin.saveMatch(null, input({ awayTeam: "Sabah" }))).id;
      for (const m of [matchId, other]) {
        await admin.admin.setOffer(m, "S4", { priceQepik: 300, isOpen: true });
        await admin.admin.setOffer(m, "S3", { priceQepik: 700, isOpen: false });
      }
    });

    test("visitors see a bookable match, its price and its free seats", async () => {
      const visitor = await club.as("visitor");
      const match = (await visitor.matches()).find((m) => m.id === matchId)!;
      assert.deepEqual([match.isBookable, match.fromPriceQepik, match.awayTeam], [true, 300, "Zirə"]);
      const sector = (await visitor.match(matchId)).sectors.find((s) => s.sectorId === "S4")!;
      assert.deepEqual([sector.total, sector.isOpen, sector.priceQepik], [263, true, 300]);
      await assert.rejects(visitor.hold(matchId, await freeSeats(1)), code("unauthenticated"));
      await assert.rejects(visitor.match("no-such-match"), code("not_found"));
    });

    test("drafts are for staff only", async () => {
      const draft = await admin.admin.saveMatch(null, input({ status: "draft", awayTeam: "Gizli" }));
      const fan = await club.as("fan");
      assert.ok(!(await fan.matches()).some((m) => m.id === draft.id));
      await assert.rejects(fan.match(draft.id), code("not_found"));
      assert.equal((await admin.admin.match(draft.id)).awayTeam, "Gizli");
    });

    test("hold, confirm, and the tickets appear with codes", async () => {
      const fan = await club.as("fan");
      const seats = await freeSeats(2);
      const before = (await fan.match(matchId)).sectors.find((s) => s.sectorId === "S4")!.available;
      const held = await fan.hold(matchId, seats);
      assert.deepEqual(
        [held.status, held.totalQepik, held.tickets.length, held.tickets[0]!.qr],
        ["held", 600, 2, null],
      );
      assert.ok(Date.parse(held.expiresAt!) > Date.now());
      const done = await fan.confirm(held.id);
      assert.deepEqual([done.status, done.isDemo, done.expiresAt], ["confirmed", true, null]);
      assert.ok(done.tickets.every((t) => t.status === "valid" && t.qr));
      assert.deepEqual((await fan.confirm(held.id)).tickets, done.tickets);
      assert.equal((await fan.match(matchId)).sectors.find((s) => s.sectorId === "S4")!.available, before - 2);
      assert.deepEqual(
        (await fan.bookings()).map((b) => b.id),
        [held.id],
      );
      const map = await fan.seatMap(matchId, "S4");
      assert.ok(seats.every((id) => map.seats.find((s) => s.id === id)!.state === "taken"));
    });

    test("refusals say why, and name the seats", async () => {
      const [a, b] = [await club.as("fan"), await club.as("fan")];
      const seats = await freeSeats(8);
      await a.hold(matchId, seats.slice(0, 2));
      await assert.rejects(
        b.hold(matchId, seats.slice(1, 3)),
        (e: { code?: string; seatIds?: number[] }) =>
          e.code === "seat_taken" && e.seatIds?.length === 1 && e.seatIds[0] === seats[1],
      );
      await assert.rejects(b.hold(matchId, seats.slice(1, 8)), code("seat_limit"));
      await assert.rejects(b.hold(matchId, []), code("validation"));
      const closed = (await admin.seatMap(matchId, "S3")).seats[0]!.id;
      await assert.rejects(b.hold(matchId, [closed]), code("sector_closed"));
    });

    test("a fan sees only their own bookings", async () => {
      const [a, b] = [await club.as("fan"), await club.as("fan")];
      const mine = await buy(a, await freeSeats(1));
      await assert.rejects(b.booking(mine.id), code("not_found"));
      await assert.rejects(b.cancel(mine.id), code("not_found"));
      await assert.rejects(a.cancel(mine.id), code("conflict"));
      assert.deepEqual(await b.bookings(), []);
    });

    test("a hold that runs out frees its seats and cannot be confirmed", async () => {
      const [a, b] = [await club.as("fan"), await club.as("fan")];
      const seats = await freeSeats(1);
      const held = await a.hold(matchId, seats);
      await club.lapse(held.id);
      assert.equal((await a.booking(held.id)).status, "expired");
      await assert.rejects(a.confirm(held.id), code("hold_expired"));
      await buy(b, seats);
    });

    test("cancelling a hold gives the seats back", async () => {
      const [a, b] = [await club.as("fan"), await club.as("fan")];
      const seats = await freeSeats(1);
      assert.equal((await a.cancel((await a.hold(matchId, seats)).id)).status, "cancelled");
      await buy(b, seats);
    });

    test("the gate lets a ticket in once, for the right match only", async () => {
      const gate = await club.as("gate");
      const ticket = (await buy(await club.as("fan"), await freeSeats(1))).tickets[0]!;
      const scan = (c: string, m: string) => gate.scan({ code: c, matchId: m, gate: "Qapı 2" });
      assert.equal((await scan(ticket.qr!, other)).result, "wrong_match");
      const first = await scan(ticket.qr!, matchId);
      assert.equal(first.result, "accepted");
      assert.deepEqual(first.seat, { sectorId: "S4", rowLabel: ticket.rowLabel, seatLabel: ticket.seatLabel });
      const again = await scan(ticket.qr!, matchId);
      assert.deepEqual([again.result, again.usedAt], ["already_used", first.scannedAt]);
      assert.equal((await scan("something else", matchId)).result, "invalid");
      assert.deepEqual(
        (await gate.scanLog(matchId)).slice(0, 3).map((l) => l.result),
        ["invalid", "already_used", "accepted"],
      );
    });

    test("fans and gate staff cannot open the admin side", async () => {
      const [fan, gate] = [await club.as("fan"), await club.as("gate")];
      await assert.rejects(fan.scan({ code: "x", matchId, gate: "" }), code("forbidden"));
      await assert.rejects(fan.admin.matches(), code("forbidden"));
      await assert.rejects(gate.admin.bookings({}), code("forbidden"));
      await assert.rejects((await club.as("manager")).admin.users(""), code("forbidden"));
      await assert.rejects((await club.as("cashier")).admin.saveMatch(null, input()), code("forbidden"));
      await assert.rejects((await club.as("visitor")).admin.matches(), code("unauthenticated"));
    });

    test("staff can find, and cancel, a booking", async () => {
      const [fan, manager] = [await club.as("fan"), await club.as("manager")];
      const booking = await buy(fan, await freeSeats(2));
      const [found] = await manager.admin.bookings({ q: booking.reference.toLowerCase() });
      assert.deepEqual([found!.id, found!.seatCount, found!.status], [booking.id, 2, "confirmed"]);
      assert.equal((await manager.admin.cancel(booking.id)).status, "cancelled");
      assert.ok((await fan.booking(booking.id)).tickets.every((t) => t.status === "void" && t.qr === null));
      assert.equal((await manager.admin.bookings({ q: booking.reference, status: "confirmed" })).length, 0);
    });

    test("the report matches what was sold, and exports", async () => {
      const id = (await admin.admin.saveMatch(null, input({ awayTeam: "Hesabat" }))).id;
      await admin.admin.setOffer(id, "S4", { priceQepik: 500, isOpen: true });
      const seats = await freeSeats(4, id);
      const booking = await buy(await club.as("fan"), seats.slice(0, 2), id);
      await admin.admin.setBlocks(id, [seats[3]!], true);
      await admin.scan({ code: booking.tickets[0]!.qr!, matchId: id, gate: "" });
      const report = await admin.admin.report(id);
      assert.deepEqual(
        [report.tickets, report.revenueQepik, report.bookings.confirmed],
        [{ sold: 2, used: 1 }, 1000, 1],
      );
      assert.deepEqual(
        report.sectors.find((s) => s.sectorId === "S4"),
        { sectorId: "S4", total: 263, sold: 2, reserved: 0, blocked: 1, used: 1, revenueQepik: 1000 },
      );
      const csv = await admin.admin.bookingsCsv(id);
      assert.ok(csv.startsWith("\uFEFF") && csv.includes(booking.reference));
      await assert.rejects(admin.admin.setBlocks(id, [seats[0]!], true), code("seat_taken"));
    });

    test("a seat plan can be added to an empty sector but not changed once sold", async () => {
      assert.equal((await admin.admin.setPlan("E1", ["ooo..ooo", "oooooooo"])).seatCount, 14);
      assert.equal((await admin.match(matchId)).sectors.find((s) => s.sectorId === "E1")!.total, 14);
      assert.equal((await admin.admin.sectors()).find((s) => s.id === "E1")!.seatCount, 14);
      await buy(await club.as("fan"), await freeSeats(1));
      await assert.rejects(admin.admin.setPlan("S4", ["ooo"]), code("plan_in_use"));
      await assert.rejects(admin.admin.setPlan("E1", ["abc"]), code("validation"));
    });

    test("bad match details are refused field by field", async () => {
      await assert.rejects(
        admin.admin.saveMatch(null, input({ homeTeam: " ", awayTeam: "" })),
        (e: { code?: string; fields?: Record<string, string> }) =>
          e.code === "validation" && Boolean(e.fields?.homeTeam) && Boolean(e.fields?.awayTeam),
      );
      await assert.rejects(admin.admin.saveMatch(null, input({ homeScore: 2 })), code("validation"));
    });

    test("news is public only once published", async () => {
      const visitor = await club.as("visitor");
      const draft = { title: "Şənbə günü oyun var", summary: "Qısa", body: "Mətn", status: "draft" as const };
      const made = await admin.admin.saveNews(null, draft);
      assert.match(made.slug, /^senbe-gunu-oyun-var/);
      await assert.rejects(visitor.newsItem(made.slug), code("not_found"));
      await admin.admin.saveNews(made.id, { ...draft, status: "published" });
      assert.equal((await visitor.newsItem(made.slug)).title, draft.title);
      assert.equal((await visitor.news())[0]!.id, made.id, "newest first");
    });

    test("roles can be changed, but never the last admin's", async () => {
      const fan = await club.as("fan");
      const { id } = await fan.me();
      assert.equal((await admin.admin.updateUser(id, { role: "gate" })).role, "gate");
      assert.deepEqual((await fan.me()).permissions, ["gate.scan"]);
      await assert.rejects(admin.admin.updateUser((await admin.me()).id, { role: "fan" }), code("last_admin"));
      assert.ok((await admin.admin.users("")).some((u) => u.id === id));
      assert.ok((await admin.admin.audit()).some((e) => e.entityId === id && e.action === "update"));
    });

    test("a fan can delete their account: unpaid seats go back on sale, bought tickets still work", async () => {
      const fan = await club.as("fan");
      const { id, email } = await fan.me();
      const [kept, dropped] = await freeSeats(2);
      const bought = await buy(fan, [kept!]);
      await fan.hold(matchId, [dropped!]);
      await assert.rejects(fan.deleteAccount(""), code("validation"));
      await fan.deleteAccount(club.password);
      await assert.rejects(fan.me(), code("unauthenticated"));

      const map = await admin.seatMap(matchId, "S4");
      assert.deepEqual(
        [kept, dropped].map((seat) => map.seats.find((s) => s.id === seat)!.state),
        ["taken", "free"],
      );
      const gate = await club.as("gate");
      const entry = await gate.scan({ code: bought.tickets[0]!.qr!, matchId, gate: "1" });
      assert.equal(entry.result, "accepted");

      assert.ok(!(await admin.admin.users("")).some((u) => u.id === id), "the account is gone from the list");
      await assert.rejects(admin.admin.updateUser(id, { isActive: true }), code("not_found"));
      assert.deepEqual(await admin.admin.bookings({ q: email }), []);
      const [booking] = await admin.admin.bookings({ q: bought.reference });
      assert.deepEqual([booking!.customerName, booking!.customerEmail], ["Silinmiş hesab", ""]);
    });

    test("staff accounts cannot delete themselves", async () => {
      const cashier = await club.as("cashier");
      await assert.rejects(cashier.deleteAccount(club.password), code("conflict"));
      assert.equal((await cashier.me()).role, "cashier");
    });

    test("profile names can be changed and logging out ends the session", async () => {
      const fan = await club.as("fan");
      assert.equal((await fan.updateProfile("  Yeni   Ad ")).fullName, "Yeni Ad");
      await fan.logout();
      await assert.rejects(fan.me(), code("unauthenticated"));
    });
  });
}
