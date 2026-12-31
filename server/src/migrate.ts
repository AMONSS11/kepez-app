// Applies the numbered SQL files in ../migrations, each once and in order.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.ts";
import { Db } from "./db.ts";

const FOLDER = new URL("../migrations/", import.meta.url);

export async function migrate(db: Db): Promise<string[]> {
  const files = (await readdir(FOLDER)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  for (const name of files) {
    const sql = await readFile(new URL(name, FOLDER), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    await db.tx(async (q) => {
      // Two servers starting together take turns here.
      await q.query("SELECT pg_advisory_xact_lock(727001)");
      await q.query(
        "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      const { rows } = await q.query<{ checksum: string }>("SELECT checksum FROM schema_migrations WHERE name = $1", [
        name,
      ]);
      if (rows[0]) {
        if (rows[0].checksum !== checksum)
          throw new Error(`${name} was edited after it was applied. Add a new migration file instead.`);
        return;
      }
      await q.query(sql);
      await q.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
      applied.push(name);
    });
  }
  return applied;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = new Db(loadConfig().databaseUrl, 1);
  const applied = await migrate(db);
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is already up to date.");
  await db.close();
}
