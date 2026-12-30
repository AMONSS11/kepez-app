import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15,
  R = 8,
  P = 1,
  KEY_BYTES = 32;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, { N: n, r, p, maxmem: 256 * n * r }, (e, key) =>
      e ? reject(e) : resolve(key),
    );
  });
}

/** Stored as scrypt$N$r$p$salt$key so the cost can be raised later without breaking old accounts. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const cost = [Number(n), Number(r), Number(p)] as const;
  if (!cost.every((c) => Number.isInteger(c) && c > 0)) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), ...cost);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
