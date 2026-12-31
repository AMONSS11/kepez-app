"use client";

import type { Booking } from "./contract.ts";
import { savedTickets, useSession } from "./session.tsx";
import { useLoad } from "./use-load.ts";

/**
 * The person's bookings. When the network fails, the copy saved on this phone is
 * used instead, because stadium networks are at their worst exactly at the gate.
 */
export function useBookings() {
  const { api, user } = useSession();
  return useLoad(async (): Promise<{ bookings: Booking[]; savedAt: string | null }> => {
    if (!user) return { bookings: [], savedAt: null };
    try {
      const bookings = await api.bookings();
      savedTickets.write(user.id, bookings);
      return { bookings, savedAt: null };
    } catch (e) {
      const saved = (e as { code?: string }).code === "network" ? savedTickets.read<Booking[]>(user.id) : null;
      if (!saved) throw e;
      return { bookings: saved.bookings, savedAt: saved.at };
    }
  }, [api, user?.id]);
}
