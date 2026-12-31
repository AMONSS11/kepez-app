// Makes the first admin account, or turns an existing account into an admin.
//   ADMIN_PASSWORD=... npm run create-admin -- name@club.az "Ad Soyad"
import { loadConfig } from "./config.ts";
import { Db } from "./db.ts";
import { migrate } from "./migrate.ts";
import { registerBody } from "./http/schemas.ts";
import { hashPassword } from "./security/passwords.ts";

const [email, fullName] = process.argv.slice(2);
const parsed = registerBody.safeParse({ email, fullName, password: process.env.ADMIN_PASSWORD });
if (!parsed.success) {
  console.error('Usage: ADMIN_PASSWORD=... npm run create-admin -- name@club.az "Ad Soyad"');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}
const db = new Db(loadConfig().databaseUrl, 1);
await migrate(db);
await db.query(
  `INSERT INTO users (email, password_hash, full_name, role) VALUES ($1, $2, $3, 'admin')
   ON CONFLICT ((lower(email))) DO UPDATE SET role = 'admin', is_active = true, password_hash = excluded.password_hash`,
  [parsed.data.email, await hashPassword(parsed.data.password), parsed.data.fullName],
);
console.log(`${parsed.data.email} is now an admin.`);
await db.close();
