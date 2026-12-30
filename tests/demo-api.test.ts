import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoApi, demoToken, memoryStorage } from "../lib/api/demo.ts";
import type { Role } from "../lib/contract.ts";
import { apiContract } from "./api-contract.ts";

apiContract("demo mode, running inside the app", async () => {
  const storage = memoryStorage();
  let clock = Date.now(),
    fans = 0;
  const now = () => clock;
  const open = (token: string | null) => createDemoApi({ storage, token: () => token, now });
  return {
    password: "uzun-parol-1",
    async as(role: Role | "visitor") {
      if (role === "visitor") return open(null);
      if (role !== "fan") return open(demoToken(role));
      const session = await open(null).register({
        email: `fan${++fans}@example.com`,
        password: "uzun-parol-1",
        fullName: "Yeni Azarkeş",
      });
      return open(session.token);
    },
    async lapse() {
      clock += 10 * 60_000 + 1;
    },
  };
});

const phone = (storage = memoryStorage(), role: Role = "fan", now = Date.now) =>
  createDemoApi({ storage, token: () => demoToken(role), now });

test("the demo opens with something to look at", async () => {
  const api = phone();
  const matches = await api.matches();
  const next = matches.find((m) => m.isBookable)!;
  assert.deepEqual([next.homeTeam, next.awayTeam, next.fromPriceQepik], ["Kəpəz", "Qarabağ", 300]);
  assert.ok(matches.some((m) => m.status === "finished") && matches.some((m) => m.kickoffAt === null));
  assert.equal((await api.news()).length, 3);
  const s4 = (await api.match(next.id)).sectors.find((s) => s.sectorId === "S4")!;
  assert.ok(s4.available > 50 && s4.available < s4.total, "some seats are already taken");
});

test("a booking is still there after the app is closed and opened again", async () => {
  const storage = memoryStorage();
  const first = phone(storage);
  const match = (await first.matches()).find((m) => m.isBookable)!;
  const seat = (await first.seatMap(match.id, "S4")).seats.find((s) => s.state === "free")!;
  const { id } = await first.confirm((await first.hold(match.id, [seat.id])).id);
  assert.equal((await phone(storage).bookings()).at(0)?.id, id);
});

test("demo tickets can never pass for real ones", async () => {
  const api = phone();
  const match = (await api.matches()).find((m) => m.isBookable)!;
  const seat = (await api.seatMap(match.id, "S4")).seats.find((s) => s.state === "free")!;
  const booking = await api.confirm((await api.hold(match.id, [seat.id])).id);
  assert.match(booking.tickets[0]!.qr!, /^DEMO\./);
});

test("passwords typed into the demo are never stored", async () => {
  const storage = memoryStorage();
  const api = createDemoApi({ storage, token: () => null });
  await api.register({ email: "real@example.com", password: "menim-esl-parolum", fullName: "Əsl Adam" });
  assert.ok(!JSON.stringify([...storage.dump()]).includes("menim-esl-parolum"));
});

test("the demo starts over once its next match has passed", async () => {
  const storage = memoryStorage();
  const old = (await phone(storage).matches()).find((m) => m.isBookable)!;
  const later = Date.parse(old.kickoffAt!) + 1000;
  const fresh = (await phone(storage, "fan", () => later).matches()).find((m) => m.isBookable)!;
  assert.ok(Date.parse(fresh.kickoffAt!) > later);
});

test("the demo works when the browser refuses to store anything", async () => {
  const blocked = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
    removeItem() {
      throw new Error("denied");
    },
  };
  const api = createDemoApi({ storage: blocked, token: () => demoToken("fan") });
  const match = (await api.matches()).find((m) => m.isBookable)!;
  const seat = (await api.seatMap(match.id, "S4")).seats.find((s) => s.state === "free")!;
  const held = await api.hold(match.id, [seat.id]);
  assert.equal((await api.booking(held.id)).status, "held");
});

test("damaged saved data is replaced instead of crashing the app", async () => {
  const storage = memoryStorage();
  storage.setItem("kepez.demo", "{broken");
  assert.ok((await phone(storage).matches()).length > 0);
});

test("deleting a ready-made demo account explains how to get it back", async () => {
  const storage = memoryStorage();
  await phone(storage).deleteAccount("istənilən");
  await assert.rejects(
    createDemoApi({ storage, token: () => null }).login({ email: "azarkes@demo.az", password: "demo" }),
    (e: Error) => /Sıfırla/.test(e.message),
  );
});
