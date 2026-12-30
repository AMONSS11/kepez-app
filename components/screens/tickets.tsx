"use client";

import Link from "next/link";
import type { Booking } from "@/lib/contract";
import { kickoff, shortDateTime } from "@/lib/format";
import { BOOKING_STATUS, isOver, versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useBookings } from "@/lib/use-bookings";
import { Icon } from "../icons";
import { SignInFirst } from "../sign-in-first";
import { ButtonLink, Empty, ErrorNotice, Loading, Notice, PageHead, SectionTitle, Wrap } from "../ui";

export function TicketsScreen() {
  const { user, ready } = useSession();
  const { data, error, loading, reload } = useBookings();
  if (ready && !user) return <SignInFirst title="Biletlərim" />;

  const live = (b: Booking) => !isOver(b.match) && ["held", "awaiting_payment", "confirmed"].includes(b.status);
  const current = (data?.bookings ?? [])
    .filter(live)
    .sort((a, b) => (a.match.kickoffAt ?? "9").localeCompare(b.match.kickoffAt ?? "9"));
  const past = (data?.bookings ?? []).filter((b) => !live(b));
  return (
    <>
      <PageHead title="Biletlərim" />
      <Wrap className="space-y-10 py-8 md:py-12">
        <ErrorNotice error={error} onRetry={reload} />
        {data?.savedAt && (
          <Notice>
            İnternet yoxdur. Biletlərin {shortDateTime(data.savedAt)} tarixli nüsxəsi göstərilir, kodlar qapıda işləyir.
          </Notice>
        )}
        {(loading || !ready) && <Loading />}
        {data && !current.length && (
          <Empty
            title="Gələcək oyunlara biletiniz yoxdur"
            action={<ButtonLink href="/oyunlar/">Oyunlara bax</ButtonLink>}
          />
        )}
        {current.length > 0 && (
          <ul className="space-y-4">
            {current.map((b) => (
              <li key={b.id}>
                <BookingLink booking={b} />
              </li>
            ))}
          </ul>
        )}
        {past.length > 0 && (
          <section>
            <SectionTitle>Əvvəlki sifarişlər</SectionTitle>
            <ul className="border-t-2 border-ink">
              {past.map((b) => (
                <li key={b.id} className="flex items-baseline justify-between gap-4 border-b border-line py-3.5">
                  <Link href={`/sifaris/?id=${b.id}`} className="font-bold hover:underline">
                    {versus(b.match)}
                  </Link>
                  <span className="text-[0.9375rem] text-slate">
                    {b.status === "confirmed" ? kickoff(b.match.kickoffAt).long : BOOKING_STATUS[b.status]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Wrap>
    </>
  );
}

function BookingLink({ booking }: { booking: Booking }) {
  const ready = booking.status === "confirmed";
  const [first, ...more] = booking.tickets;
  return (
    <Link
      href={ready ? `/bilet/?sifaris=${booking.id}` : `/sifaris/?id=${booking.id}`}
      className={`flex items-center gap-4 rounded-sm p-4 md:p-6 ${ready ? "bg-sun hover:bg-sun-deep" : "border-2 border-ink hover:bg-mist"}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-bold leading-snug md:text-2xl">{versus(booking.match)}</span>
        <span className="mt-0.5 block first-letter:uppercase">{kickoff(booking.match.kickoffAt).long}</span>
        <span className="mt-1 block font-medium">
          {!ready
            ? BOOKING_STATUS[booking.status]
            : more.length
              ? `${booking.tickets.length} bilet, sektor ${[...new Set(booking.tickets.map((t) => t.sectorId))].join(", ")}`
              : `Sektor ${first!.sectorId}, sıra ${first!.rowLabel}, yer ${first!.seatLabel}`}
        </span>
      </span>
      <Icon name={ready ? "ticket" : "next"} className="size-8 shrink-0" />
    </Link>
  );
}
