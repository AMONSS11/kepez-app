// Fills an empty database with the sample content the app's demo mode shows.
// For development and testing only:  DEMO_PASSWORD=... npm run seed:demo
import { DEMO_ACCOUNTS } from "../../lib/api/demo.ts";
import { demoMatches, DEMO_NEWS } from "../../lib/demo-data.ts";
import { LAYOUTS, planSeats, SECTORS, TIERS } from "../../lib/stadium.ts";
import { loadConfig } from "./config.ts";
import { Db } from "./db.ts";
import { migrate } from "./migrate.ts";
import { hashPassword } from "./security/passwords.ts";
import { slugify } from "./services/news.ts";
import { setUpStadium } from "./setup-stadium.ts";

const config = loadConfig();
const password = process.env.DEMO_PASSWORD ?? "";
if (config.env === "production") throw new Error("Demo data must never go into the live database.");
if (password.length < 8) throw new Error("Set DEMO_PASSWORD (at least 8 characters) for the demo accounts.");

const db = new Db(config.databaseUrl, 1);
await migrate(db);
const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM matches");
if (rows[0]!.n > 0) throw new Error("The database already has matches, so nothing was added.");

const passwordHash = await hashPassword(password);
await db.tx(async (q) => {
  for (const a of DEMO_ACCOUNTS) {
    await q.query(
      "INSERT INTO users (email, password_hash, full_name, role) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
      [a.email, passwordHash, a.fullName, a.role],
    );
  }
  await setUpStadium(q);
  for (const s of SECTORS) {
    const seats = planSeats(LAYOUTS[s.id] ?? []);
    await q.query(
      `INSERT INTO seats (sector_id, row_label, seat_label, grid_row, grid_col)
       SELECT $1, r, n, gr, gc FROM unnest($2::text[], $3::text[], $4::int[], $5::int[]) AS plan (r, n, gr, gc) ON CONFLICT DO NOTHING`,
      [
        s.id,
        seats.map((x) => x.rowLabel),
        seats.map((x) => x.seatLabel),
        seats.map((x) => x.gridRow),
        seats.map((x) => x.gridCol),
      ],
    );
  }
  for (const m of demoMatches()) {
    const made = await q.query<{ id: string }>(
      `INSERT INTO matches (competition, home_team, away_team, venue, kickoff_at, status, home_score, away_score)
       VALUES ($1, $2, $3, $4, $5::timestamptz, $6, $7, $8) RETURNING id`,
      [m.competition, m.homeTeam, m.awayTeam, m.venue, m.kickoffAt, m.status, m.homeScore, m.awayScore],
    );
    for (const s of SECTORS) {
      if (s.t === "n") continue;
      await q.query("INSERT INTO match_sectors (match_id, sector_id, price_qepik, is_open) VALUES ($1, $2, $3, true)", [
        made.rows[0]!.id,
        s.id,
        TIERS[s.t][0] * 100,
      ]);
    }
  }
  for (const [i, n] of DEMO_NEWS.entries()) {
    await q.query(
      "INSERT INTO news (slug, title, summary, body, status, published_at) VALUES ($1, $2, $3, $4, 'published', now() - make_interval(days => $5)) ON CONFLICT DO NOTHING",
      [slugify(n.title), n.title, n.summary, n.body, i],
    );
  }
});
console.log(`Demo data added. Accounts: ${DEMO_ACCOUNTS.map((a) => a.email).join(", ")}`);
await db.close();
