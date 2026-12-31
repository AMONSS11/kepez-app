import { serve } from "@hono/node-server";
import { loadConfig } from "./config.ts";
import { Db } from "./db.ts";
import { createApp } from "./http/app.ts";
import { migrate } from "./migrate.ts";
import { releaseLapsedBookings } from "./services/bookings.ts";

const log = (msg: string, extra: object = {}) => console.log(JSON.stringify({ level: "info", msg, ...extra }));

const config = loadConfig();
const db = new Db(config.databaseUrl);
const applied = await migrate(db);
if (applied.length) log("database updated", { applied });

const server = serve({ fetch: createApp({ db, config }).fetch, port: config.port }, ({ port }) =>
  log("server ready", { port, payment: config.paymentMode }),
);

const housekeeping = setInterval(async () => {
  try {
    const released = await releaseLapsedBookings(db);
    if (released) log("lapsed bookings released", { released });
    await db.query("DELETE FROM sessions WHERE expires_at < now()");
    await db.query("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "housekeeping failed", error: String(e) }));
  }
}, 60_000);

// Finish the requests in progress before stopping, so nobody loses a booking to a restart.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    log("stopping", { signal });
    clearInterval(housekeeping);
    server.close(() => void db.close().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
