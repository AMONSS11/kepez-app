import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "../src/security/passwords.ts";
import { signTicket, readTicketCode } from "../src/security/ticket-codes.ts";
import { loadConfig } from "../src/config.ts";

const key = () => randomBytes(32);

test("a password verifies only against its own hash", async () => {
  const hash = await hashPassword("sarı-göylər-1959");
  assert.equal(await verifyPassword("sarı-göylər-1959", hash), true);
  assert.equal(await verifyPassword("sari-goyler-1959", hash), false);
  assert.ok(!hash.includes("1959"));
});

test("the same password never produces the same hash twice", async () => {
  assert.notEqual(await hashPassword("eyni-parol-123"), await hashPassword("eyni-parol-123"));
});

test("a damaged password hash is refused instead of crashing", async () => {
  for (const bad of ["", "scrypt$1$2", "plaintext", "scrypt$x$y$z$a$b"]) {
    assert.equal(await verifyPassword("anything", bad), false);
  }
});

test("a ticket code reads back to the ticket it was made for", () => {
  const k = key(),
    id = randomUUID();
  assert.equal(readTicketCode(signTicket(id, k), [k]), id);
});

test("changing any single character of a ticket code makes it invalid", () => {
  const k = key(),
    code = signTicket(randomUUID(), k);
  for (let i = 0; i < code.length; i++) {
    // The last character of each base64url part carries padding bits, so try several swaps.
    for (const ch of ["A", "z", "7", "-"]) {
      if (code[i] === ch) continue;
      const forged = code.slice(0, i) + ch + code.slice(i + 1);
      assert.equal(readTicketCode(forged, [k]), null, `accepted a forged code at position ${i}`);
    }
  }
});

test("a code signed with someone else's key is refused", () => {
  assert.equal(readTicketCode(signTicket(randomUUID(), key()), [key()]), null);
});

test("codes signed with the previous key still work while keys are being changed", () => {
  const oldKey = key(),
    newKey = key(),
    id = randomUUID();
  assert.equal(readTicketCode(signTicket(id, oldKey), [newKey, oldKey]), id);
});

test("text that is not a ticket code is refused", () => {
  const k = key();
  for (const junk of [
    "",
    "KPZ1",
    "KPZ1..",
    "https://example.com",
    "DEMO." + randomUUID(),
    "KPZ1." + "A".repeat(5000),
  ]) {
    assert.equal(readTicketCode(junk, [k]), null);
  }
});

test("a ticket code is short and holds only the ticket id and signature", () => {
  const code = signTicket("00000000-0000-4000-8000-000000000001", key());
  assert.match(code, /^KPZ1\.[\w-]{22}\.[\w-]{22}$/);
});

test("the server refuses to start with unsafe settings", () => {
  const base = { DATABASE_URL: "postgres://x@y/z", TICKET_SIGNING_KEY: randomBytes(32).toString("hex") };
  assert.throws(() => loadConfig({ ...base, TICKET_SIGNING_KEY: "short" }), /TICKET_SIGNING_KEY/);
  assert.throws(() => loadConfig({ ...base, TICKET_SIGNING_KEY: undefined }), /TICKET_SIGNING_KEY/);
  assert.throws(() => loadConfig({ ...base, NODE_ENV: "production", PAYMENT_MODE: "demo" }), /PAYMENT_MODE/);
  assert.equal(loadConfig({ ...base, NODE_ENV: "production", PAYMENT_MODE: "cashdesk" }).paymentMode, "cashdesk");
});
