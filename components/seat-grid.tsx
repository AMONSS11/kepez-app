"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Seat } from "@/lib/contract";

const STATE_TEXT = { free: "boş", taken: "tutulub", blocked: "satışda deyil" } as const;

const LOOK = {
  free: "border-2 border-club bg-white text-club hover:bg-sun hover:border-ink hover:text-ink",
  picked: "border-2 border-ink bg-sun text-ink font-bold",
  gone: "bg-line text-transparent",
  blocked: "bg-slate text-white hover:bg-sun hover:text-ink",
};

type Props = {
  sectorId: string;
  seats: Seat[];
  picked: ReadonlySet<number>;
  onToggle(seat: Seat): void;
  /** Admins may also pick blocked seats, to release them. */
  canPick?(seat: Seat): boolean;
};

export function SeatGrid({ sectorId, seats, picked, onToggle, canPick = (s) => s.state === "free" }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const columns = Math.max(0, ...seats.map((s) => s.gridCol)) + 1;
  const rows = useMemo(() => [...new Map(seats.map((s) => [s.gridRow, s.rowLabel]))], [seats]);

  // Open at the seats already chosen, or in the middle of the sector.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const chosen = el.querySelector<HTMLElement>("[aria-pressed=true]");
    el.scrollLeft = chosen ? chosen.offsetLeft - el.clientWidth / 2 : (el.scrollWidth - el.clientWidth) / 2;
  }, [sectorId]);

  return (
    <div ref={scroller} className="relative -mx-4 overflow-x-auto pb-3 [--rows:3.25rem] sm:mx-0 sm:[--rows:2.25rem]">
      <div
        role="group"
        aria-label={`Sektor ${sectorId}, yerlər`}
        className="grid w-max gap-1 pr-4 sm:pr-0"
        style={{ gridTemplateColumns: `var(--rows) repeat(${columns}, 1.875rem)` }}
      >
        {rows.map(([gridRow, label]) => (
          <span
            key={gridRow}
            aria-hidden="true"
            style={{ gridRow: gridRow + 1, gridColumn: 1 }}
            className="sticky left-0 z-10 flex h-[1.875rem] items-center bg-white pl-4 font-display text-lg leading-none sm:pl-0"
          >
            {label}
          </span>
        ))}
        {seats.map((s) => {
          const isPicked = picked.has(s.id),
            pickable = canPick(s);
          const look = isPicked ? LOOK.picked : s.state === "free" ? LOOK.free : pickable ? LOOK.blocked : LOOK.gone;
          return (
            <button
              key={s.id}
              type="button"
              disabled={!pickable}
              aria-pressed={isPicked}
              onClick={() => onToggle(s)}
              aria-label={`Sıra ${s.rowLabel}, yer ${s.seatLabel}, ${STATE_TEXT[s.state]}`}
              style={{ gridRow: s.gridRow + 1, gridColumn: s.gridCol + 2 }}
              className={`size-[1.875rem] rounded-sm text-xs leading-none tabular-nums transition-colors duration-100 ${look}`}
            >
              {s.seatLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SeatLegend({ admin = false }: { admin?: boolean }) {
  const item = (look: string, text: string) => (
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className={`size-5 rounded-sm ${look}`} />
      {text}
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[0.9375rem]">
      {item("border-2 border-club bg-white", "Boş")}
      {item("border-2 border-ink bg-sun", admin ? "Seçilib" : "Seçiminiz")}
      {item("bg-line", admin ? "Satılıb" : "Tutulub")}
      {admin && item("bg-slate", "Bağlıdır")}
    </ul>
  );
}
