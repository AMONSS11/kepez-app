export const TIERS = { r: [3, "#c8102e"], g: [5, "#0a6b2b"], d: [10, "#14226e"], l: [20, "#1e88e5"], n: [0, "#8b93a1"] } as const;
// id,x,y,w,h,tier
export const SECTORS = `S1,60,20,75,60,r W6,140,20,130,110,g W5,275,20,30,110,g W4,310,20,80,110,d V1,395,70,103,60,n V2,502,70,103,60,n W3,610,20,80,110,d W2,695,20,30,110,g W1,730,20,130,110,g N7,865,20,75,60,r
S2,20,85,115,125,r S3,20,215,55,90,r S4,20,310,55,80,r S5,20,395,55,90,r S6,20,490,115,125,r S7,60,620,75,60,r 115,80,215,55,90,r 114,80,310,55,80,r 113,80,395,55,90,r
N6,865,85,115,125,r N5,925,215,55,90,r N4,925,310,55,80,r N3,925,395,55,90,r N2,865,490,115,125,r N1,865,620,75,60,r 106,865,215,55,90,r 107,865,310,55,80,r 108,865,395,55,90,r
E1,140,570,135,110,g E2,280,570,90,110,g V6,375,570,60,50,l V5,440,570,60,50,l V4,505,570,60,50,l V3,570,570,60,50,l E3,375,625,60,55,d E4,440,625,60,55,d E5,505,625,60,55,d E6,570,625,60,55,d E7,635,570,90,110,g E8,730,570,130,110,g`
  .split(/\s+/).map((s) => {
    const [id, x, y, w, h, t] = s.split(",") as [string, string, string, string, string, keyof typeof TIERS];
    return { id, x: +x, y: +y, w: +w, h: +h, t };
  });
// Positions read from the close-up image; "o" = seat. Row letters and seat numbers are not known yet.
export const LAYOUTS: Record<string, string[]> = {"S3": ["oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo"], "S4": ["oooooooooo....ooooooooooo", "oooooooooo....ooooooooooo", "oooooooooo....ooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo", "ooooooooooooooooooooooooo"], "S5": ["oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo", "oooooooooooooooooooooooooooooooo"]};

/** Size of the drawing the sector positions above refer to. */
export const MAP = { width: 1000, height: 700 };

export type Tier = keyof typeof TIERS;
export type Sector = (typeof SECTORS)[number];

export type PlanSeat = { rowLabel: string; seatLabel: string; gridRow: number; gridCol: number };

/** Turns a drawn plan into numbered seats. A gap keeps its place but does not use up a number. */
export function planSeats(rows: string[]): PlanSeat[] {
  const seats: PlanSeat[] = [];
  let row = 0;
  rows.forEach((line, gridRow) => {
    if (!line.includes("o")) return;
    row += 1;
    let seat = 0;
    [...line].forEach((mark, gridCol) => {
      if (mark === "o") seats.push({ rowLabel: String(row), seatLabel: String(++seat), gridRow, gridCol });
    });
  });
  return seats;
}
