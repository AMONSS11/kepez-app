import { z } from "zod";
import type { PaymentMode } from "../../lib/contract.ts";

export type Config = {
  env: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  /** Current key first, then the previous one while keys are being changed. */
  ticketKeys: Buffer[];
  corsOrigins: string[];
  trustProxy: boolean;
  paymentMode: PaymentMode;
  holdMinutes: number;
  cashdeskHoldHours: number;
  maxSeatsPerMatch: number;
  fanSessionDays: number;
  staffSessionHours: number;
};

const signingKey = z
  .string()
  .regex(/^[0-9a-f]{64}$/i, "must be 64 hex characters (make one with: openssl rand -hex 32)");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  DATABASE_URL: z.string().min(1, "is required"),
  TICKET_SIGNING_KEY: signingKey,
  TICKET_SIGNING_KEY_PREVIOUS: signingKey.optional(),
  CORS_ORIGINS: z.string().default("http://localhost:3000,https://localhost"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  PAYMENT_MODE: z.enum(["demo", "cashdesk"]).default("demo"),
  HOLD_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  CASHDESK_HOLD_HOURS: z.coerce.number().int().min(1).max(240).default(24),
  MAX_SEATS_PER_MATCH: z.coerce.number().int().min(1).max(50).default(6),
  FAN_SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  STAFF_SESSION_HOURS: z.coerce.number().int().min(1).max(168).default(12),
});

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")} ${i.message}`);
    throw new Error(`Server settings are not valid:\n${lines.join("\n")}`);
  }
  const e = parsed.data;
  if (e.NODE_ENV === "production" && e.PAYMENT_MODE === "demo") {
    throw new Error(
      "PAYMENT_MODE=demo gives out tickets for free, so it is not allowed when NODE_ENV=production. Use cashdesk.",
    );
  }
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    ticketKeys: [e.TICKET_SIGNING_KEY, e.TICKET_SIGNING_KEY_PREVIOUS]
      .filter((k) => k !== undefined)
      .map((k) => Buffer.from(k, "hex")),
    corsOrigins: e.CORS_ORIGINS.split(",")
      .map((o) => o.trim())
      .filter(Boolean),
    trustProxy: e.TRUST_PROXY === "true",
    paymentMode: e.PAYMENT_MODE,
    holdMinutes: e.HOLD_MINUTES,
    cashdeskHoldHours: e.CASHDESK_HOLD_HOURS,
    maxSeatsPerMatch: e.MAX_SEATS_PER_MATCH,
    fanSessionDays: e.FAN_SESSION_DAYS,
    staffSessionHours: e.STAFF_SESSION_HOURS,
  };
}
