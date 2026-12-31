import { test } from "node:test";
import assert from "node:assert/strict";
import { MAP, planSeats, SECTORS, LAYOUTS, TIERS } from "../lib/stadium.ts";

test("the stadium plan is unchanged from the original app", () => {
  assert.equal(SECTORS.length, 40);
  assert.equal(new Set(SECTORS.map((s) => s.id)).size, 40);
  assert.deepEqual(Object.keys(LAYOUTS), ["S3", "S4", "S5"]);
  assert.deepEqual(
    Object.entries(TIERS).map(([k, [price]]) => [k, price]),
    [
      ["r", 3],
      ["g", 5],
      ["d", 10],
      ["l", 20],
      ["n", 0],
    ],
  );
});

test("every sector fits on the map and no two overlap", () => {
  for (const a of SECTORS) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= MAP.width && a.y + a.h <= MAP.height, a.id);
    for (const b of SECTORS) {
      if (a.id >= b.id) continue;
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!overlap, `${a.id} overlaps ${b.id}`);
    }
  }
});

test("seats are numbered along the row and gaps do not use up a number", () => {
  assert.deepEqual(planSeats(["oo..o", ".....", "o"]), [
    { rowLabel: "1", seatLabel: "1", gridRow: 0, gridCol: 0 },
    { rowLabel: "1", seatLabel: "2", gridRow: 0, gridCol: 1 },
    { rowLabel: "1", seatLabel: "3", gridRow: 0, gridCol: 4 },
    { rowLabel: "2", seatLabel: "1", gridRow: 2, gridCol: 0 },
  ]);
});

test("the known sectors have the seats read from the club's plan", () => {
  assert.deepEqual(
    ["S3", "S4", "S5"].map((id) => planSeats(LAYOUTS[id]!).length),
    [352, 263, 352],
  );
});
