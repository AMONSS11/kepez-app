// The text inside a ticket's QR code: KPZ1.<ticket id>.<signature>
// It carries no name, email or seat. Without the server's key nobody can make one.
import { createHmac, timingSafeEqual } from "node:crypto";

const VERSION = "KPZ1";

const signature = (idPart: string, key: Buffer) =>
  createHmac("sha256", key).update(`${VERSION}.${idPart}`).digest().subarray(0, 16).toString("base64url");

export function signTicket(ticketId: string, key: Buffer): string {
  const idPart = Buffer.from(ticketId.replaceAll("-", ""), "hex").toString("base64url");
  return `${VERSION}.${idPart}.${signature(idPart, key)}`;
}

/** Returns the ticket id, or null when the code was not made by this server. */
export function readTicketCode(code: string, keys: Buffer[]): string | null {
  const match = /^KPZ1\.([\w-]{22})\.([\w-]{22})$/.exec(code);
  if (!match) return null;
  const [, idPart, given] = match as unknown as [string, string, string];
  // Comparing the text itself also rejects alternative spellings of the same bytes.
  if (!keys.some((key) => timingSafeEqual(Buffer.from(signature(idPart, key)), Buffer.from(given)))) return null;
  const hex = Buffer.from(idPart, "base64url").toString("hex");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
