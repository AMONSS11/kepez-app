import { test } from "node:test";
import assert from "node:assert/strict";
import { setUpStadium } from "../src/setup-stadium.ts";
import { startApi } from "./helpers.ts";

test("setting up a real club adds the sector map, and no made-up seats, matches or people", async () => {
  const api = await startApi();
  assert.equal(await setUpStadium(api.db), 40);
  const count = async (table: string) =>
    (await api.db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
  assert.deepEqual(
    [await count("sectors"), await count("seats"), await count("matches"), await count("users")],
    [40, 0, 0, 0],
  );
  assert.equal(await setUpStadium(api.db), 0, "running it again adds nothing");
});
