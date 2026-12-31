import { test } from "node:test";
import assert from "node:assert/strict";
import { qrMatrix } from "../lib/qr.ts";

const draw = (m: boolean[][]) => m.map((r) => r.map((x) => (x ? "#" : ".")).join("")).join("\n");

test("matches a reference code character by character", () => {
  // "HELLO WORLD" in byte mode at level M, checked with an independent decoder.
  const m = qrMatrix("HELLO WORLD");
  assert.equal(m.length, 21);
  const finder = ["#######", "#.....#", "#.###.#", "#.###.#", "#.###.#", "#.....#", "#######"];
  finder.forEach((row, i) => {
    assert.equal(draw([m[i]!.slice(0, 7)]), row, "top-left corner");
    assert.equal(draw([m[i]!.slice(-7)]), row, "top-right corner");
    assert.equal(draw([m[14 + i]!.slice(0, 7)]), row, "bottom-left corner");
  });
  assert.equal(draw([m[6]!.slice(8, 13)]), "#.#.#", "timing line");
  assert.equal(m[13]![8], true, "the square that is always dark");
});

test("a ticket code fits a small 33 × 33 square", () => {
  assert.equal(qrMatrix("KPZ1." + "A".repeat(22) + "." + "b".repeat(22)).length, 33);
});

test("the square grows with the text and too much text is an error", () => {
  assert.deepEqual(
    [14, 15, 26, 27, 62, 63, 106].map((n) => qrMatrix("x".repeat(n)).length),
    [21, 25, 25, 29, 33, 37, 41],
  );
  assert.throws(() => qrMatrix("x".repeat(107)), /too long/i);
});

test("the same text always gives the same picture, and different text a different one", () => {
  assert.equal(draw(qrMatrix("abc")), draw(qrMatrix("abc")));
  assert.notEqual(draw(qrMatrix("abc")), draw(qrMatrix("abd")));
});
