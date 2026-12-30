// Adds the stadium's sectors to a new database. Seats are not included: the club
// adds its official seat plan, sector by sector, in the admin panel.
//   npm run setup:stadium
import { fileURLToPath } from "node:url";
import { SECTORS } from "../../lib/stadium.ts";
import { loadConfig } from "./config.ts";
import { Db, type Queryable } from "./db.ts";
import { migrate } from "./migrate.ts";

/** Returns how many sectors were new. */
export async function setUpStadium(q: Queryable): Promise<number> {
  const { rowCount } = await q.query(
    `INSERT INTO sectors (id, tier, map_x, map_y, map_w, map_h)
     SELECT * FROM unnest($1::text[], $2::text[], $3::int[], $4::int[], $5::int[], $6::int[]) ON CONFLICT DO NOTHING`,
    [
      SECTORS.map((s) => s.id),
      SECTORS.map((s) => s.t),
      SECTORS.map((s) => s.x),
      SECTORS.map((s) => s.y),
      SECTORS.map((s) => s.w),
      SECTORS.map((s) => s.h),
    ],
  );
  return rowCount ?? 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = new Db(loadConfig().databaseUrl, 1);
  await migrate(db);
  console.log(`Sectors added: ${await setUpStadium(db)}`);
  await db.close();
}
