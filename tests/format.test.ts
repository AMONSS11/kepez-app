import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, fromBakuInput, kickoff, money, toBakuInput } from "../lib/format.ts";

test("prices are written the Azerbaijani way", () => {
  assert.equal(money(300), "3 ₼");
  assert.equal(money(1250), "12,50 ₼");
  assert.equal(money(5), "0,05 ₼");
  assert.equal(money(0), "0 ₼");
  assert.equal(money(1_234_500), "12 345 ₼");
});

test("kick-off is always shown in Gəncə time, wherever the phone is", () => {
  const k = kickoff("2027-01-09T14:00:00.000Z", new Date("2027-01-02T00:00:00Z"));
  assert.deepEqual([k.day, k.month, k.monthShort, k.weekday, k.time], ["9", "yanvar", "yan", "şənbə", "18:00"]);
  assert.equal(k.long, "9 yanvar, şənbə, 18:00");
});

test("a late evening in UTC is already the next day in Gəncə", () => {
  const k = kickoff("2027-01-09T21:30:00Z", new Date("2027-01-02T00:00:00Z"));
  assert.equal(k.long, "10 yanvar, bazar, 01:30");
});

test("the year appears only when it is not this year", () => {
  assert.equal(
    kickoff("2025-05-01T12:00:00Z", new Date("2027-01-02T00:00:00Z")).long,
    "1 may 2025, cümə axşamı, 16:00",
  );
});

test("lists with little room get a short kick-off, still with the year when it matters", () => {
  const now = new Date("2026-12-31T00:00:00Z");
  assert.equal(kickoff("2026-12-12T14:00:00Z", now).short, "12 dek, 18:00");
  assert.equal(kickoff("2027-01-09T14:00:00Z", now).short, "9 yan 2027, 18:00");
});

test("a match without a date says so", () => {
  assert.equal(kickoff(null).long, "Tarix təyin ediləcək");
  assert.equal(kickoff(null).short, "tarixsiz");
});

test("the time typed into an admin form is Gəncə time and survives a round trip", () => {
  assert.equal(fromBakuInput("2027-03-20T19:30"), "2027-03-20T15:30:00.000Z");
  assert.equal(toBakuInput("2027-03-20T15:30:00.000Z"), "2027-03-20T19:30");
  assert.equal(fromBakuInput(""), null);
  assert.equal(toBakuInput(null), "");
});

test("the hold clock counts down and stops at zero", () => {
  assert.equal(clock(581_000), "9:41");
  assert.equal(clock(59_999), "0:59");
  assert.equal(clock(-5), "0:00");
  assert.equal(clock(3 * 3600_000 + 65_000), "3:01:05");
});
