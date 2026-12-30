// Prices, dates and times the way they are written in Azerbaijani.
// Match times are always Gəncə time (UTC+4 all year), whatever the phone is set to.

const HOUR = 3_600_000;
const BAKU = 4 * HOUR;

const MONTHS = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avqust",
  "sentyabr",
  "oktyabr",
  "noyabr",
  "dekabr",
];
const MONTHS_SHORT = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avq", "sen", "okt", "noy", "dek"];
const WEEKDAYS = ["bazar", "bazar ertəsi", "çərşənbə axşamı", "çərşənbə", "cümə axşamı", "cümə", "şənbə"];

const two = (n: number) => String(n).padStart(2, "0");
const inBaku = (time: number) => new Date(time + BAKU);

/** 1250 → "12,50 ₼". Prices are kept in qəpik so no rounding ever creeps in. */
export function money(qepik: number): string {
  const manat = Math.floor(qepik / 100)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, " ");
  return qepik % 100 ? `${manat},${two(qepik % 100)} ₼` : `${manat} ₼`;
}

export type Kickoff = {
  known: boolean;
  day: string;
  month: string;
  monthShort: string;
  weekday: string;
  time: string;
  long: string;
  /** For pickers on small screens: "9 yan 2027, 18:00" */
  short: string;
};

export function kickoff(iso: string | null, now = new Date()): Kickoff {
  if (!iso) {
    const empty = { day: "", month: "", monthShort: "", weekday: "", time: "" };
    return { known: false, ...empty, long: "Tarix təyin ediləcək", short: "tarixsiz" };
  }
  const d = inBaku(Date.parse(iso));
  const day = String(d.getUTCDate()),
    month = MONTHS[d.getUTCMonth()]!,
    monthShort = MONTHS_SHORT[d.getUTCMonth()]!,
    weekday = WEEKDAYS[d.getUTCDay()]!;
  const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  const sameYear = d.getUTCFullYear() === inBaku(now.getTime()).getUTCFullYear();
  const year = sameYear ? "" : ` ${d.getUTCFullYear()}`;
  return {
    known: true,
    day,
    month,
    monthShort,
    weekday,
    time,
    long: `${day} ${month}${year}, ${weekday}, ${time}`,
    short: `${day} ${monthShort}${year}, ${time}`,
  };
}

/** "30 dekabr 2026" */
export function dateOnly(iso: string): string {
  const d = inBaku(Date.parse(iso));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "30 dek, 18:04" */
export function shortDateTime(iso: string): string {
  const d = inBaku(Date.parse(iso));
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** Time left, as m:ss, or h:mm:ss when it is over an hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(s / 60);
  return minutes < 60 ? `${minutes}:${two(s % 60)}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(s % 60)}`;
}

/** For <input type="datetime-local">, which has no time zone of its own. */
export const toBakuInput = (iso: string | null) => (iso ? inBaku(Date.parse(iso)).toISOString().slice(0, 16) : "");
export const fromBakuInput = (value: string) =>
  value ? new Date(Date.parse(`${value}:00Z`) - BAKU).toISOString() : null;
