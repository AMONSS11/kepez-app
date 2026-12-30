import type { ErrorCode } from "../../lib/contract.ts";

type Details = { fields?: Record<string, string>; seatIds?: number[]; retryAfter?: number };

const DEFAULTS: Record<Exclude<ErrorCode, "network">, [status: number, message: string]> = {
  validation: [422, "Məlumatları yoxlayın."],
  unauthenticated: [401, "Davam etmək üçün hesabınıza daxil olun."],
  forbidden: [403, "Bu bölməyə icazəniz yoxdur."],
  not_found: [404, "Tapılmadı."],
  seat_taken: [409, "Seçdiyiniz yerlərdən biri artıq tutulub."],
  seat_unavailable: [409, "Seçdiyiniz yerlərdən biri satışda deyil."],
  sector_closed: [409, "Bu sektor satışda deyil."],
  sales_closed: [409, "Bu oyuna bilet satışı bağlıdır."],
  seat_limit: [409, "Bir oyun üçün icazə verilən yer sayını keçdiniz."],
  hold_expired: [409, "Yerlərin saxlanma vaxtı bitib. Yerləri yenidən seçin."],
  email_taken: [409, "Bu e-poçt artıq qeydiyyatdan keçib."],
  bad_credentials: [401, "E-poçt və ya parol səhvdir."],
  account_disabled: [403, "Hesab deaktiv edilib. Kluba müraciət edin."],
  rate_limited: [429, "Çox sayda cəhd edildi. Bir az sonra yenidən yoxlayın."],
  plan_in_use: [409, "Bu sektora bilet satılıb, oturacaq planını dəyişmək olmaz."],
  last_admin: [409, "Klubda ən azı bir aktiv admin qalmalıdır."],
  conflict: [409, "Bu əməliyyat indiki vəziyyətdə mümkün deyil."],
  internal: [500, "Serverdə xəta baş verdi. Bir az sonra yenidən yoxlayın."],
};

/** An expected refusal that is safe to show to the person. Anything else becomes a plain 500. */
export class AppError extends Error {
  readonly code: Exclude<ErrorCode, "network">;
  readonly status: number;
  readonly details: Details;

  constructor(code: Exclude<ErrorCode, "network">, details: Details & { message?: string; status?: number } = {}) {
    const [status, message] = DEFAULTS[code];
    super(details.message ?? message);
    this.code = code;
    this.status = details.status ?? status;
    this.details = details;
  }
}

export const notFound = () => new AppError("not_found");
