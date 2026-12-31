import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { ClubSettings, Match, MatchDetail, NewsItem, SeatMap } from "../../lib/contract.ts";
import { startApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi();
});

test("visitors see matches without logging in, but never drafts", async () => {
  const shown = await api.match({ away: "Zirə" });
  const draft = await api.match({ status: "draft", away: "Gizli" });
  const list = await api.call<Match[]>("GET", "/v1/matches");
  assert.equal(list.status, 200);
  assert.ok(list.body.some((m) => m.id === shown));
  assert.ok(!list.body.some((m) => m.id === draft));
  assert.equal((await api.call("GET", `/v1/matches/${draft}`)).status, 404);
  assert.equal((await api.call("GET", `/v1/matches/${draft}/sectors/A`)).status, 404);
});

test("matches come in date order with undated ones last", async () => {
  const day = 864e5,
    at = (d: number) => new Date(Date.now() + d * day).toISOString();
  const [c, a, b] = [
    await api.match({ kickoff: null, away: "C" }),
    await api.match({ kickoff: at(20), away: "A" }),
    await api.match({ kickoff: at(30), away: "B" }),
  ];
  const ids = (await api.call<Match[]>("GET", "/v1/matches")).body
    .map((m) => m.id)
    .filter((id) => [a, b, c].includes(id));
  assert.deepEqual(ids, [a, b, c]);
});

test("a match says whether it can be bought and from what price", async () => {
  const match = await api.match();
  const { body } = await api.call<MatchDetail>("GET", `/v1/matches/${match}`);
  assert.equal(body.isBookable, true);
  assert.equal(body.fromPriceQepik, 300, "the closed 10 ₼ sector and the unpriced one do not count");
  const started = await api.match({ kickoff: new Date(Date.now() - 1000).toISOString() });
  assert.equal((await api.call<MatchDetail>("GET", `/v1/matches/${started}`)).body.isBookable, false);
});

test("a sector without a seat plan is listed as having no seats", async () => {
  const { body } = await api.call<MatchDetail>("GET", `/v1/matches/${await api.match()}`);
  assert.deepEqual(
    body.sectors.find((s) => s.sectorId === "C"),
    { sectorId: "C", priceQepik: null, isOpen: false, total: 0, available: 0 },
  );
});

test("the seat map shows free, taken and blocked seats and nothing about who booked", async () => {
  const [fan, match, ids] = [await api.user("fan", "Gizli Adam"), await api.match(), await api.seatIds("A", 3)];
  await api.buy(fan.token, match, [ids[0]!]);
  await api.db.query("INSERT INTO seat_blocks (match_id, seat_id) VALUES ($1, $2)", [match, ids[1]]);
  const res = await api.call<SeatMap>("GET", `/v1/matches/${match}/sectors/A`);
  assert.equal(res.body.seats.length, 20);
  const state = (id: number) => res.body.seats.find((s) => s.id === id)!.state;
  assert.deepEqual(ids.map(state), ["taken", "blocked", "free"]);
  assert.ok(!res.text.includes("Gizli") && !res.text.includes(fan.email) && !res.text.includes(fan.id));
});

test("made-up addresses are not found rather than server errors", async () => {
  const match = await api.match();
  for (const path of [
    "/v1/matches/not-a-uuid",
    `/v1/matches/${api.uuid()}`,
    `/v1/matches/${match}/sectors/ZZ`,
    `/v1/matches/${match}/sectors/a'--`,
    "/v1/news/none",
  ]) {
    assert.equal((await api.call("GET", encodeURI(path))).status, 404, path);
  }
});

test("published news is public, drafts are not", async () => {
  await api.db.query(`INSERT INTO news (slug, title, summary, body, status, published_at) VALUES
    ('birinci', 'Birinci', 's', 'b', 'published', now()), ('gizli', 'Gizli', 's', 'b', 'draft', NULL),
    ('gelecek', 'Gələcək', 's', 'b', 'published', now() + interval '1 day')`);
  const list = await api.call<NewsItem[]>("GET", "/v1/news");
  assert.deepEqual(
    list.body.map((n) => n.slug),
    ["birinci"],
  );
  assert.equal((await api.call<NewsItem>("GET", "/v1/news/birinci")).body.title, "Birinci");
  assert.equal((await api.call("GET", "/v1/news/gizli")).status, 404);
  assert.equal((await api.call("GET", "/v1/news/gelecek")).status, 404);
});

test("the app can read the booking rules, and the health check answers", async () => {
  assert.deepEqual((await api.call<ClubSettings>("GET", "/v1/settings")).body, {
    paymentMode: "demo",
    holdMinutes: 10,
    maxSeatsPerMatch: 6,
  });
  assert.equal((await api.call("GET", "/health")).status, 200);
});
