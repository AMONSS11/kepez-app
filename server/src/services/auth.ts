import { createHash, randomBytes } from "node:crypto";
import type { Role, Session, User } from "../../../lib/contract.ts";
import type { Config } from "../config.ts";
import { isPgError, PG, type Db, type Queryable } from "../db.ts";
import { AppError } from "../errors.ts";
import { hashPassword, verifyPassword } from "../security/passwords.ts";
import { isStaff, PERMISSIONS } from "../security/permissions.ts";
import { closeBooking } from "./bookings.ts";
import { assertBelow, clearAttempts, countAttempt } from "./limits.ts";

export type UserRow = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: Date;
};

const HOUR = 3600,
  QUARTER = 900;
const hashToken = (token: string) => createHash("sha256").update(token).digest();

// Checked against when the email is unknown, so both cases take the same time.
const decoy = hashPassword(randomBytes(16).toString("hex"));

export const toUser = (r: UserRow): User => ({
  id: r.id,
  email: r.email,
  fullName: r.full_name,
  role: r.role,
  isActive: r.is_active,
  permissions: PERMISSIONS[r.role],
  createdAt: r.created_at.toISOString(),
});

async function openSession(q: Queryable, config: Config, user: UserRow): Promise<Session> {
  const token = randomBytes(32).toString("base64url");
  const hours = isStaff(user.role) ? config.staffSessionHours : config.fanSessionDays * 24;
  const { rows } = await q.query<{ expires_at: Date }>(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(hours => $3)) RETURNING expires_at",
    [hashToken(token), user.id, hours],
  );
  return { token, expiresAt: rows[0]!.expires_at.toISOString(), user: toUser(user) };
}

export async function register(
  db: Db,
  config: Config,
  ip: string,
  input: { email: string; password: string; fullName: string },
) {
  // Generous, because many fans can share one mobile-network address.
  await countAttempt(db, { key: `register:${ip}`, max: 60, seconds: HOUR });
  const passwordHash = await hashPassword(input.password);
  try {
    const { rows } = await db.query<UserRow>(
      "INSERT INTO users (email, password_hash, full_name) VALUES ($1, $2, $3) RETURNING *",
      [input.email, passwordHash, input.fullName],
    );
    return await openSession(db, config, rows[0]!);
  } catch (e) {
    if (isPgError(e, PG.uniqueViolation, "users_email_key"))
      throw new AppError("email_taken", { fields: { email: "Bu e-poçt artıq qeydiyyatdan keçib." } });
    throw e;
  }
}

export async function login(db: Db, config: Config, ip: string, input: { email: string; password: string }) {
  const byIp = { key: `login-ip:${ip}`, max: 30, seconds: QUARTER };
  const byEmail = { key: `login-email:${input.email}`, max: 10, seconds: QUARTER };
  await assertBelow(db, byIp);
  await countAttempt(db, byEmail);

  const { rows } = await db.query<UserRow & { password_hash: string }>("SELECT * FROM users WHERE lower(email) = $1", [
    input.email,
  ]);
  const user = rows[0];
  const ok = await verifyPassword(input.password, user?.password_hash ?? (await decoy));
  if (!user || !ok) {
    await countAttempt(db, byIp);
    throw new AppError("bad_credentials");
  }
  if (!user.is_active) throw new AppError("account_disabled");
  await clearAttempts(db, byEmail.key);
  return openSession(db, config, user);
}

export async function findSession(q: Queryable, token: string): Promise<User | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const { rows } = await q.query<UserRow>(
    "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active",
    [hashToken(token)],
  );
  return rows[0] ? toUser(rows[0]) : null;
}

export async function logout(q: Queryable, token: string) {
  await q.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}

/** Asks for the password again before something that matters. Counted, so it cannot be guessed. */
async function checkPassword(db: Db, userId: string, password: string, onWrong: Record<string, string>) {
  await countAttempt(db, { key: `password:${userId}`, max: 10, seconds: QUARTER });
  const { rows } = await db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [userId]);
  if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash)))
    throw new AppError("validation", { fields: onWrong });
}

export async function changePassword(
  db: Db,
  userId: string,
  token: string,
  input: { currentPassword: string; newPassword: string },
) {
  await checkPassword(db, userId, input.currentPassword, { currentPassword: "Hazırkı parol səhvdir." });
  const passwordHash = await hashPassword(input.newPassword);
  await db.tx(async (q) => {
    await q.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, userId]);
    await q.query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", [userId, hashToken(token)]);
  });
}

export async function updateProfile(q: Queryable, userId: string, fullName: string): Promise<User> {
  const { rows } = await q.query<UserRow>("UPDATE users SET full_name = $1 WHERE id = $2 RETURNING *", [
    fullName,
    userId,
  ]);
  return toUser(rows[0]!);
}

/**
 * Removes the name, email and password for good. Unpaid seats go back on sale. Sales and entry records stay
 * without a name, and bought tickets still open the gate. Someone who has worked for the club stays named in
 * its journal, and current staff cannot do this at all, so nobody can cover their tracks.
 */
export async function deleteAccount(db: Db, userId: string, password: string) {
  await checkPassword(db, userId, password, { password: "Parol səhvdir." });
  await db.tx(async (q) => {
    const { rows } = await q.query<UserRow>("SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [
      userId,
    ]);
    const user = rows[0];
    if (!user) return;
    if (user.role !== "fan")
      throw new AppError("conflict", {
        message: "Əməkdaş hesabı silinmir. Əvvəlcə admin rolunuzu “Azarkeş” etməlidir.",
      });
    const unpaid = await q.query<{ id: string }>(
      "SELECT id FROM bookings WHERE user_id = $1 AND status IN ('held', 'awaiting_payment') ORDER BY id FOR UPDATE",
      [userId],
    );
    for (const booking of unpaid.rows) await closeBooking(q, booking.id);
    await q.query(
      `UPDATE users SET email = 'deleted-' || id || '@deleted.invalid', password_hash = '', is_active = false, deleted_at = now(),
         full_name = CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor_id = $1) OR EXISTS (SELECT 1 FROM ticket_scans WHERE scanned_by = $1)
           THEN full_name ELSE 'Silinmiş hesab' END
       WHERE id = $1`,
      [userId],
    );
    await q.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    await clearAttempts(q, `login-email:${user.email}`);
  });
}
