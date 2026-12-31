"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Booking, Ticket } from "@/lib/contract";
import { kickoff, shortDateTime } from "@/lib/format";
import { seatText, versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useBookings } from "@/lib/use-bookings";
import { Icon } from "../icons";
import { QrCode } from "../qr-code";
import { SignInFirst } from "../sign-in-first";
import { ButtonLink, Empty, ErrorNotice, Loading, Wrap } from "../ui";

export function TicketScreen() {
  const id = useSearchParams().get("sifaris") ?? "";
  const { user, ready } = useSession();
  const { data, error, loading, reload } = useBookings();
  if (ready && !user) return <SignInFirst title="Bilet" />;
  const booking = data?.bookings.find((b) => b.id === id);
  if (!booking) {
    return (
      <Wrap className="py-10">
        {loading || !ready ? (
          <Loading />
        ) : error ? (
          <ErrorNotice error={error} onRetry={reload} />
        ) : (
          <Empty title="Bu bilet tapılmadı" action={<ButtonLink href="/biletlerim/">Biletlərim</ButtonLink>} />
        )}
      </Wrap>
    );
  }
  return <TicketViewer booking={booking} savedAt={data!.savedAt} />;
}

function TicketViewer({ booking, savedAt }: { booking: Booking; savedAt: string | null }) {
  const firstUnused = Math.max(
    0,
    booking.tickets.findIndex((t) => t.status === "valid"),
  );
  const [index, setIndex] = useState(firstUnused);
  const ticket = booking.tickets[index]!,
    many = booking.tickets.length > 1;
  useScreenOn();
  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-club pb-[calc(2rem+var(--safe-bottom))] pt-3">
      <Wrap className="max-w-md!">
        <div className="mb-2 flex min-h-11 items-center justify-between text-white">
          <Link
            href="/biletlerim/"
            className="-ml-1.5 inline-flex min-h-11 items-center gap-0.5 font-medium underline-offset-4 hover:underline"
          >
            <Icon name="back" className="size-5" />
            Biletlərim
          </Link>
          {many && (
            <div className="flex items-center gap-1">
              <Step label="Əvvəlki bilet" icon="back" disabled={index === 0} onClick={() => setIndex(index - 1)} />
              <span className="min-w-14 text-center font-bold tabular-nums" aria-live="polite">
                {index + 1} / {booking.tickets.length}
              </span>
              <Step
                label="Növbəti bilet"
                icon="next"
                disabled={index === booking.tickets.length - 1}
                onClick={() => setIndex(index + 1)}
              />
            </div>
          )}
        </div>
        <TicketCard key={ticket.id} booking={booking} ticket={ticket} />
        {savedAt && <p className="mt-4 text-center text-white">İnternetsiz göstərilir. Kod qapıda işləyir.</p>}
      </Wrap>
    </div>
  );
}

function Step({ label, icon, ...rest }: { label: string; icon: "back" | "next" } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-11 place-items-center rounded-sm hover:bg-white/15 disabled:opacity-35"
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

export function TicketCard({ booking, ticket }: { booking: Booking; ticket: Ticket }) {
  const usable = ticket.status === "valid" && ticket.qr;
  return (
    <article className="text-ink" aria-label={`${versus(booking.match)}, ${seatText(ticket)}`}>
      <header className="rounded-t-sm bg-sun px-5 pb-4 pt-4">
        <h1 className="font-display text-[2rem] leading-tight">{versus(booking.match)}</h1>
        <p className="font-medium first-letter:uppercase">{kickoff(booking.match.kickoffAt).long}</p>
        <p>{booking.match.venue}</p>
      </header>
      <dl className="grid grid-cols-3 bg-white px-5 pb-1 pt-4">
        <Place name="Sektor" value={ticket.sectorId} />
        <Place name="Sıra" value={ticket.rowLabel} />
        <Place name="Yer" value={ticket.seatLabel} />
      </dl>
      <div className="ticket-tear h-6 bg-white" aria-hidden="true">
        <div className="mx-6 h-1/2 border-b-2 border-dashed border-line" />
      </div>
      <div className="relative rounded-b-sm bg-white px-5 pb-5">
        {usable ? (
          <QrCode text={ticket.qr!} label="Biletin QR kodu" className="mx-auto w-full max-w-[17rem]" />
        ) : (
          <div className="grid min-h-56 place-items-center px-6 text-center">
            <p className="text-xl font-bold">
              {ticket.status === "used"
                ? `Bu biletlə giriş edilib${ticket.usedAt ? `: ${shortDateTime(ticket.usedAt)}` : ""}`
                : ticket.status === "held"
                  ? "QR kod ödənişdən sonra görünəcək"
                  : "Bu bilet ləğv edilib"}
            </p>
          </div>
        )}
        <p className="mt-2 text-center text-[0.9375rem]">
          Sifariş nömrəsi: <strong className="tabular-nums">{booking.reference}</strong>
        </p>
        {booking.isDemo && (
          <p className="mt-3 rounded-sm bg-ink py-2 text-center font-bold text-white">
            Demo bilet, girişdə etibarlı deyil
          </p>
        )}
      </div>
    </article>
  );
}

function Place({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt className="text-[0.9375rem] text-slate">{name}</dt>
      <dd className="font-display text-6xl leading-[1.1] tabular-nums">{value}</dd>
    </div>
  );
}

/** Keeps the phone from going dark in the queue. */
function useScreenOn() {
  useEffect(() => {
    let lock: { release(): Promise<void> } | undefined,
      gone = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock?.request("screen");
        if (gone) void lock?.release();
      } catch {
        /* not allowed here, for example on low battery */
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}
