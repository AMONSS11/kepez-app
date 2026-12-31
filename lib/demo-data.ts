// Sample content for demo mode and local development. None of it is official:
// dates, results and sold seats are made up, and the app says so on every page.
import { CLUB } from "./club.ts";
import type { MatchInput, NewsInput } from "./contract.ts";

const DAY = 864e5,
  HOUR = 36e5,
  BAKU = 4 * HOUR;

/** The first Saturday at least `minDays` away, at `hour` o'clock in Gəncə. */
function saturday(now: number, minDays: number, hour: number): string {
  const d = new Date(now + BAKU + minDays * DAY);
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
  d.setUTCHours(hour, 0, 0, 0);
  return new Date(d.getTime() - BAKU).toISOString();
}

export function demoMatches(now = Date.now()): MatchInput[] {
  const match = (
    home: string,
    away: string,
    kickoffAt: string | null,
    status: MatchInput["status"],
    score?: [number, number],
  ): MatchInput => ({
    competition: "Premyer Liqa",
    homeTeam: home,
    awayTeam: away,
    kickoffAt,
    status,
    notes: "",
    venue: home === CLUB.name ? CLUB.stadium : `${home} stadionu`,
    homeScore: score?.[0] ?? null,
    awayScore: score?.[1] ?? null,
  });
  return [
    match(CLUB.name, "Qarabağ", saturday(now, 6, 18), "on_sale"),
    match("Turan Tovuz", CLUB.name, saturday(now, 13, 16), "scheduled"),
    match(CLUB.name, "Zirə", saturday(now, 20, 17), "on_sale"),
    match(CLUB.name, "Neftçi", null, "scheduled"),
    match(CLUB.name, "Şamaxı", saturday(now, -9, 17), "finished", [2, 1]),
    match("Araz-Naxçıvan", CLUB.name, saturday(now, -16, 16), "finished", [1, 1]),
    match(CLUB.name, "Sabah", saturday(now, -23, 18), "finished", [0, 1]),
  ];
}

export const DEMO_NEWS: NewsInput[] = [
  {
    title: "Biletləri artıq telefondan almaq olar",
    summary: "Sektoru və yeri seçin, bilet QR kodu ilə telefonunuzda qalsın.",
    body: "Oyun səhifəsini açın, stadion planında sektora toxunun və boş yerləri seçin. Seçdiyiniz yerlər 10 dəqiqə sizin üçün saxlanılır. Sifarişi təsdiqlədikdən sonra biletlər “Biletlərim” bölməsində görünür.\n\nBir oyun üçün ən çox 6 yer almaq olar.",
    status: "published",
  },
  {
    title: "QR biletlə stadiona necə daxil olmalı",
    summary: "Hər yerin öz kodu var və hər kod yalnız bir dəfə işləyir.",
    body: "Qapıda “Biletlərim” bölməsini açın və kodu nəzarətçiyə göstərin. Qrupla gəlirsinizsə, hər yerin kodunu ayrıca göstərin.\n\nKodun şəklini başqasına göndərməyin: kod ilk dəfə oxunan anda istifadə olunmuş sayılır.",
    status: "published",
  },
  {
    title: "Sektorlar və qiymətlər",
    summary: "Qiymət sektorun yerindən asılıdır: 3 manatdan 20 manata qədər.",
    body: "Planda hər rəng bir qiyməti göstərir. Boz sektorlar satışda deyil.\n\nBəzi sektorların oturacaq planı hələ əlavə edilməyib. Klub rəsmi planı təqdim etdikdən sonra onlar da satışa çıxacaq.",
    status: "published",
  },
];

/** Small repeatable random numbers, so the demo looks the same every time it is reset. */
export function repeatableRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
