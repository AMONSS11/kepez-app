import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { AuditEntry, Session, User } from "../../lib/contract.ts";
import { PASSWORD, startApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi();
});

const login = (email: string, password: string, ip?: string) =>
  api.call<Session>("POST", "/v1/auth/login", { body: { email, password }, ip });

test("a new fan can register and is logged in straight away", async () => {
  const res = await api.call<Session>("POST", "/v1/auth/register", {
    body: { email: "Leyla@Example.com ", password: PASSWORD, fullName: " Leyla  Əliyeva " },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, "leyla@example.com");
  assert.equal(res.body.user.fullName, "Leyla Əliyeva");
  assert.equal(res.body.user.role, "fan");
  assert.deepEqual(res.body.user.permissions, []);
  const me = await api.call<User>("GET", "/v1/me", { token: res.body.token });
  assert.equal(me.body.id, res.body.user.id);
});

test("nobody can make themselves an admin while registering", async () => {
  const res = await api.call("POST", "/v1/auth/register", {
    body: { email: "sneaky@example.com", password: PASSWORD, fullName: "Sneaky", role: "admin" },
  });
  assert.equal(res.status, 422);
  const { rows } = await api.db.query("SELECT 1 FROM users WHERE email = 'sneaky@example.com'");
  assert.equal(rows.length, 0);
});

test("an email address can be registered once, whatever its letter case", async () => {
  const fan = await api.user();
  const res = await api.call("POST", "/v1/auth/register", {
    body: { email: fan.email.toUpperCase(), password: PASSWORD, fullName: "Başqa Adam" },
  });
  assert.equal(res.status, 409);
  assert.equal(res.error.code, "email_taken");
});

test("bad registration details are reported field by field", async () => {
  const res = await api.call("POST", "/v1/auth/register", {
    body: { email: "not-an-email", password: "123", fullName: "" },
  });
  assert.equal(res.status, 422);
  assert.deepEqual(Object.keys(res.error.fields ?? {}).sort(), ["email", "fullName", "password"]);
});

test("a password that is just the email address is refused", async () => {
  const res = await api.call("POST", "/v1/auth/register", {
    body: { email: "tural@example.com", password: "tural@example.com", fullName: "Tural" },
  });
  assert.equal(res.status, 422);
  assert.ok(res.error.fields?.password);
});

test("a wrong password and an unknown email look exactly the same", async () => {
  const fan = await api.user();
  const wrong = await login(fan.email, "wrong-password", "192.0.2.1");
  const unknown = await login("nobody@example.com", "wrong-password", "192.0.2.2");
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.text, unknown.text);
});

test("repeated wrong passwords lock the account out for a while", async () => {
  const fan = await api.user();
  const codes: string[] = [];
  for (let i = 0; i < 12; i++) codes.push((await login(fan.email, `guess-${i}`, `192.0.2.${10 + i}`)).error.code);
  assert.equal(codes[0], "bad_credentials");
  assert.equal(codes.at(-1), "rate_limited");
  const correct = await login(fan.email, PASSWORD, "192.0.2.99");
  assert.equal(correct.status, 429);
  assert.ok(Number(correct.headers.get("retry-after")) > 0);
});

test("one address cannot guess passwords across many accounts", async () => {
  let last = 0;
  for (let i = 0; i < 40; i++) last = (await login(`spray${i}@example.com`, "123456789", "192.0.2.200")).status;
  assert.equal(last, 429);
});

test("logging out ends the session", async () => {
  const fan = await api.user();
  assert.equal((await api.call("POST", "/v1/auth/logout", { token: fan.token })).status, 204);
  assert.equal((await api.call("GET", "/v1/me", { token: fan.token })).status, 401);
});

test("an expired session is refused", async () => {
  const fan = await api.user();
  await api.db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [fan.id]);
  const res = await api.call("GET", "/v1/me", { token: fan.token });
  assert.equal(res.status, 401);
  assert.equal(res.error.code, "unauthenticated");
});

test("a disabled account loses its open sessions and cannot log in", async () => {
  const fan = await api.user();
  await api.db.query("UPDATE users SET is_active = false WHERE id = $1", [fan.id]);
  assert.equal((await api.call("GET", "/v1/me", { token: fan.token })).status, 401);
  const res = await login(fan.email, PASSWORD, "192.0.2.50");
  assert.equal(res.status, 403);
  assert.equal(res.error.code, "account_disabled");
});

test("changing the password needs the old one and logs out other devices", async () => {
  const fan = await api.user();
  const phone = await login(fan.email, PASSWORD, "192.0.2.60");
  const bad = await api.call("POST", "/v1/auth/password", {
    token: fan.token,
    body: { currentPassword: "nope-nope", newPassword: "yeni-parol-2026" },
  });
  assert.equal(bad.status, 422);
  const ok = await api.call("POST", "/v1/auth/password", {
    token: fan.token,
    body: { currentPassword: PASSWORD, newPassword: "yeni-parol-2026" },
  });
  assert.equal(ok.status, 204);
  assert.equal((await api.call("GET", "/v1/me", { token: fan.token })).status, 200, "this device stays logged in");
  assert.equal(
    (await api.call("GET", "/v1/me", { token: phone.body.token })).status,
    401,
    "the other device is logged out",
  );
  assert.equal((await login(fan.email, "yeni-parol-2026", "192.0.2.61")).status, 200);
});

test("the database never holds a usable password or session token", async () => {
  const fan = await api.user();
  const { rows } = await api.db.query<{ dump: string }>(
    "SELECT u.password_hash || encode(s.token_hash, 'escape') || encode(s.token_hash, 'base64') AS dump FROM users u JOIN sessions s ON s.user_id = u.id WHERE u.id = $1",
    [fan.id],
  );
  assert.ok(!rows[0]!.dump.includes(PASSWORD));
  assert.ok(!rows[0]!.dump.includes(fan.token));
});

const erase = (token: string, password: string) => api.call("DELETE", "/v1/me", { token, body: { password } });

/** The names of the tables where this text appears anywhere. */
async function tablesWith(text: string) {
  const { rows: tables } = await api.db.query<{ name: string }>(
    "SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
  );
  const found: string[] = [];
  for (const { name } of tables) {
    const { rows } = await api.db.query(`SELECT 1 FROM ${name} t WHERE strpos(to_jsonb(t)::text, $1) > 0 LIMIT 1`, [
      text,
    ]);
    if (rows[0]) found.push(name);
  }
  return found;
}

test("deleting an account needs the password and signs out every device", async () => {
  const fan = await api.user();
  const phone = await login(fan.email, PASSWORD, "192.0.2.70");
  const wrong = await erase(fan.token, "nope-nope");
  assert.equal(wrong.status, 422);
  assert.ok(wrong.error.fields?.password);
  assert.equal((await api.call("GET", "/v1/me", { token: fan.token })).status, 200, "a wrong password changes nothing");
  assert.equal((await erase(fan.token, PASSWORD)).status, 204);
  for (const token of [fan.token, phone.body.token])
    assert.equal((await api.call("GET", "/v1/me", { token })).status, 401);
  assert.equal((await login(fan.email, PASSWORD, "192.0.2.71")).error.code, "bad_credentials");
});

test("a deleted account leaves no name or email anywhere in the database", async () => {
  const email = "silinecek@example.com",
    fullName = "Zümrüd Qəribəsoyadlı";
  const register = () =>
    api.call<Session>("POST", "/v1/auth/register", { body: { email, password: PASSWORD, fullName }, ip: "192.0.2.72" });
  const fan = (await register()).body;
  await login(email, "nope-nope", "192.0.2.73");
  await api.buy(fan.token, await api.match(), await api.seatIds("A", 1));
  assert.ok((await tablesWith(fullName)).includes("users"), "the search itself works");
  assert.equal((await erase(fan.token, PASSWORD)).status, 204);
  assert.deepEqual([await tablesWith(email), await tablesWith(fullName)], [[], []]);
  const again = await register();
  assert.equal(again.status, 201, "the same email can start over");
  assert.notEqual(again.body.user.id, fan.user.id);
});

test("people who worked for the club stay named in its journal after deleting their account", async () => {
  const manager = await api.user("manager", "Keçmiş Menecer");
  const match = await api.match();
  const body = { seatIds: await api.seatIds("A", 1), blocked: true };
  await api.call("PUT", `/v1/admin/matches/${match}/blocks`, { token: manager.token, body });
  const refused = await erase(manager.token, PASSWORD);
  assert.equal(refused.error.code, "conflict", "current staff cannot disappear from the journal");
  await api.db.query("UPDATE users SET role = 'fan' WHERE id = $1", [manager.id]);
  assert.equal((await erase(manager.token, PASSWORD)).status, 204);
  assert.deepEqual(await tablesWith(manager.email), []);
  const admin = await api.user("admin");
  const journal = await api.call<AuditEntry[]>("GET", "/v1/admin/audit", { token: admin.token });
  assert.ok(journal.body.some((e) => e.actor === "Keçmiş Menecer" && e.action === "block"));
});

test("broken and oversized requests get a clear refusal", async () => {
  const broken = await api.call("POST", "/v1/auth/login", { raw: "{not json" });
  assert.equal(broken.status, 400);
  assert.equal(broken.error.code, "validation");
  const huge = await api.call("POST", "/v1/auth/login", { raw: JSON.stringify({ email: "a".repeat(200_000) }) });
  assert.equal(huge.status, 413);
});

test("only the club's own app addresses may call the server from a browser", async () => {
  const ask = (origin: string) =>
    api.call("OPTIONS", "/v1/matches", { headers: { origin, "access-control-request-method": "GET" } });
  assert.equal((await ask("https://localhost")).headers.get("access-control-allow-origin"), "https://localhost");
  assert.equal((await ask("https://evil.example")).headers.get("access-control-allow-origin"), null);
});

test("unknown addresses return a normal not-found error", async () => {
  const res = await api.call("GET", "/v1/nothing-here");
  assert.equal(res.status, 404);
  assert.equal(res.error.code, "not_found");
});
