import { z } from "zod";
import type { BookingStatus, MatchInput, MatchStatus, NewsInput, Role } from "../../../lib/contract.ts";

const line = (max: number, required?: string) => {
  const text = z.string("Mətn yazın.").transform((s) => s.trim().replace(/\s+/g, " "));
  return text.pipe(
    required
      ? z.string().min(1, required).max(max, `Ən çox ${max} simvol.`)
      : z.string().max(max, `Ən çox ${max} simvol.`),
  );
};
const longText = (max: number) => z.string("Mətn yazın.").trim().max(max, `Ən çox ${max} simvol.`);

const email = z
  .string("E-poçt ünvanını yazın.")
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("E-poçt ünvanını düzgün yazın."));
const newPassword = z
  .string("Parol yazın.")
  .min(8, "Parol ən azı 8 simvol olmalıdır.")
  .max(128, "Parol ən çox 128 simvol ola bilər.");
const fullName = line(80).pipe(z.string().min(2, "Ad və soyadınızı yazın."));

export const registerBody = z
  .strictObject({ email, password: newPassword, fullName })
  .refine((v) => v.password.trim().toLowerCase() !== v.email, {
    path: ["password"],
    message: "Parol e-poçt ünvanı ilə eyni ola bilməz.",
  });
export const loginBody = z.strictObject({ email, password: z.string("Parol yazın.").min(1, "Parol yazın.").max(128) });
export const passwordBody = z.strictObject({ currentPassword: z.string().max(128), newPassword });
export const profileBody = z.strictObject({ fullName });
export const deleteAccountBody = z.strictObject({
  password: z.string("Parolu yazın.").min(1, "Parolu yazın.").max(128),
});

export const holdBody = z.strictObject({
  matchId: z.uuid(),
  seatIds: z.array(z.int32().positive()).min(1, "Ən azı bir yer seçin.").max(100),
});

export const scanBody = z.strictObject({
  code: z.string().min(1, "Kodu yazın.").max(500),
  matchId: z.uuid(),
  gate: line(40).default(""),
});

const MATCH_STATUSES = [
  "draft",
  "scheduled",
  "on_sale",
  "sales_closed",
  "finished",
  "cancelled",
] as const satisfies MatchStatus[];
export const BOOKING_STATUSES = [
  "held",
  "awaiting_payment",
  "confirmed",
  "cancelled",
  "expired",
] as const satisfies BookingStatus[];
const ROLES = ["fan", "gate", "cashier", "manager", "admin"] as const satisfies Role[];
const score = z.int("Hesab tam ədəd olmalıdır.").min(0, "Hesab mənfi ola bilməz.").max(99).nullable();

export const matchBody = z
  .strictObject({
    competition: line(80),
    homeTeam: line(60, "Ev sahibini yazın."),
    awayTeam: line(60, "Qonaq komandanı yazın."),
    venue: line(80),
    kickoffAt: z.iso.datetime({ offset: true, error: "Tarix və saatı düzgün yazın." }).nullable(),
    status: z.enum(MATCH_STATUSES),
    homeScore: score,
    awayScore: score,
    notes: longText(1000),
  })
  .superRefine((m, ctx) => {
    if (m.homeTeam.toLowerCase() === m.awayTeam.toLowerCase())
      ctx.addIssue({ code: "custom", path: ["awayTeam"], message: "Komandalar fərqli olmalıdır." });
    if ((m.homeScore === null) !== (m.awayScore === null))
      ctx.addIssue({ code: "custom", path: ["awayScore"], message: "Hər iki komandanın hesabını yazın." });
  }) satisfies z.ZodType<MatchInput>;

export const offerBody = z.strictObject({
  priceQepik: z.int("Qiyməti düzgün yazın.").min(0, "Qiymət mənfi ola bilməz.").max(1_000_000, "Qiymət çox böyükdür."),
  isOpen: z.boolean(),
});
export const blocksBody = z.strictObject({
  seatIds: z.array(z.int32().positive()).min(1, "Ən azı bir yer seçin.").max(5000),
  blocked: z.boolean(),
});
export const planBody = z
  .strictObject({
    rows: z
      .array(z.string().regex(/^[o.]{1,150}$/, "Yalnız o (yer) və . (boşluq) işarələrindən istifadə edin."))
      .min(1)
      .max(100, "Ən çox 100 sıra."),
  })
  .refine((v) => v.rows.some((r) => r.includes("o")), { path: ["rows"], message: "Planda ən azı bir yer olmalıdır." });

export const newsBody = z.strictObject({
  title: line(160, "Başlıq yazın."),
  summary: longText(400),
  body: longText(20_000),
  status: z.enum(["draft", "published"]),
}) satisfies z.ZodType<NewsInput>;

export const userBody = z
  .strictObject({ role: z.enum(ROLES).optional(), isActive: z.boolean().optional() })
  .refine((v) => v.role !== undefined || v.isActive !== undefined, { message: "Dəyişiklik seçin." });
