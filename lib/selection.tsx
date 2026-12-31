"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type PickedSeat = { id: number; sectorId: string; rowLabel: string; seatLabel: string; priceQepik: number };
type Selection = { matchId: string; seats: PickedSeat[] };

const KEY = "kepez.selection";
const NONE: PickedSeat[] = [];

type SelectionValue = {
  seatsFor(matchId: string): PickedSeat[];
  toggle(matchId: string, seat: PickedSeat): void;
  drop(seatIds: number[]): void;
  clear(): void;
};
const SelectionContext = createContext<SelectionValue | null>(null);

/** Seats picked so far, across sectors. Survives the trip to the login page and back. */
export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    try {
      setSelection(JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Selection | null);
    } catch {
      /* start empty */
    }
  }, []);
  const update = useCallback((change: (s: Selection | null) => Selection | null) => {
    setSelection((s) => {
      const next = change(s);
      try {
        sessionStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* kept in memory only */
      }
      return next;
    });
  }, []);

  const value = useMemo<SelectionValue>(
    () => ({
      seatsFor: (matchId) => (selection?.matchId === matchId ? selection.seats : NONE),
      toggle: (matchId, seat) =>
        update((s) => {
          const seats = s?.matchId === matchId ? s.seats : [];
          return {
            matchId,
            seats: seats.some((x) => x.id === seat.id) ? seats.filter((x) => x.id !== seat.id) : [...seats, seat],
          };
        }),
      drop: (seatIds) => update((s) => s && { ...s, seats: s.seats.filter((x) => !seatIds.includes(x.id)) }),
      clear: () => update(() => null),
    }),
    [selection, update],
  );
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection(): SelectionValue {
  const value = useContext(SelectionContext);
  if (!value) throw new Error("useSelection needs SelectionProvider");
  return value;
}
