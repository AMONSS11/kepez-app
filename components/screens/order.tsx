"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Booking } from "@/lib/contract";
import { clock, kickoff, money, shortDateTime } from "@/lib/format";
import { versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { SignInFirst } from "../sign-in-first";
import { Button, ButtonLink, Empty, ErrorNotice, Loading, Notice, PageHead, Wrap } from "../ui";

export function OrderScreen() {
  const id = useSearchParams().get("id") ?? "";
  const { api, user, ready } = useSession();
  const page = useLoad(async () => {
    if (!user) return undefined;
    const [booking, settings] = await Promise.all([api.booking(id), api.settings()]);
    return { booking, settings };
  }, [api, id, user?.id]);

  if (ready && !user) return <SignInFirst title="Sifariş" />;
  if (!page.data) {
    return (
      <Wrap className="py-10">
        {page.loading || !ready ? (
          <Loading />
        ) : page.error?.code === "not_found" ? (
          <Empty title="Bu sifariş tapılmadı" action={<ButtonLink href="/biletlerim/">Biletlərim</ButtonLink>} />
        ) : (
          <ErrorNotice error={page.error} onRetry={page.reload} />
        )}
      </Wrap>
    );
  }
  const { booking, settings } = page.data;
  const update = (b: Booking) => page.set({ booking: b, settings });
  if (booking.status === "held")
    return (
      <Held
        booking={booking}
        cashdesk={settings.paymentMode === "cashdesk"}
        onChange={update}
        onExpired={page.reload}
      />
    );
  if (booking.status === "confirmed") return <Done booking={booking} />;
  if (booking.status === "awaiting_payment") return <Unpaid booking={booking} onChange={update} />;
  return <Closed booking={booking} />;
}

function Held({
  booking,
  cashdesk,
  onChange,
  onExpired,
}: {
  booking: Booking;
  cashdesk: boolean;
  onChange(b: Booking): void;
  onExpired(): void;
}) {
  const { api } = useSession();
  const confirm = useAction(),
    cancel = useAction();
  const left = useCountdown(booking.expiresAt!, onExpired);
  return (
    <>
      <PageHead title="Sifarişiniz">
        <p>Yerlər sizin üçün saxlanılır:</p>
        <p role="timer" className="mt-1 font-display text-7xl leading-none tabular-nums">
          {clock(left)}
        </p>
      </PageHead>
      <Wrap className="max-w-2xl! space-y-6 py-8">
        <Summary booking={booking} />
        {booking.isDemo ? (
          <Notice>Demo rejimi: ödəniş alınmır və bu biletlər stadionda etibarlı deyil.</Notice>
        ) : (
          cashdesk && <Notice>Ödəniş klubun kassasında edilir. Təsdiqdən sonra sifariş nömrəsini alacaqsınız.</Notice>
        )}
        <ErrorNotice error={confirm.error ?? cancel.error} />
        <div className="flex flex-wrap gap-3">
          <Button
            busy={confirm.busy}
            disabled={cancel.busy}
            className="flex-1"
            onClick={async () => {
              const b = await confirm.run(() => api.confirm(booking.id));
              if (b) onChange(b);
              else onExpired();
            }}
          >
            Sifarişi təsdiqlə
          </Button>
          <Button
            tone="outline"
            busy={cancel.busy}
            disabled={confirm.busy}
            onClick={async () => {
              const b = await cancel.run(() => api.cancel(booking.id));
              if (b) onChange(b);
            }}
          >
            Ləğv et
          </Button>
        </div>
      </Wrap>
    </>
  );
}

function Done({ booking }: { booking: Booking }) {
  const many = booking.tickets.length > 1;
  return (
    <>
      <PageHead title={many ? "Biletləriniz hazırdır" : "Biletiniz hazırdır"}>
        <p>
          Sifariş nömrəsi: <strong className="tabular-nums">{booking.reference}</strong>
        </p>
      </PageHead>
      <Wrap className="max-w-2xl! space-y-6 py-8">
        <div className="ticket-in">
          <Summary booking={booking} />
        </div>
        <p className="text-lg">Stadionun girişində {many ? "hər yerin" : "biletin"} QR kodunu nəzarətçiyə göstərin.</p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`/bilet/?sifaris=${booking.id}`} className="flex-1">
            QR kodu göstər
          </ButtonLink>
          <ButtonLink href="/biletlerim/" tone="outline">
            Biletlərim
          </ButtonLink>
        </div>
      </Wrap>
    </>
  );
}

function Unpaid({ booking, onChange }: { booking: Booking; onChange(b: Booking): void }) {
  const { api } = useSession();
  const cancel = useAction();
  return (
    <>
      <PageHead title="Ödəniş gözlənilir">
        <p>Kassada bu nömrəni deyin:</p>
        <p className="mt-1 font-display text-5xl tabular-nums">{booking.reference}</p>
      </PageHead>
      <Wrap className="max-w-2xl! space-y-6 py-8">
        <Summary booking={booking} />
        <Notice>
          Ödənişi {shortDateTime(booking.expiresAt!)} tarixinədək edin. Sonra yerlər yenidən satışa çıxır. QR kodlar
          ödənişdən sonra görünəcək.
        </Notice>
        <ErrorNotice error={cancel.error} />
        <Button
          tone="outline"
          busy={cancel.busy}
          onClick={async () => {
            const b = await cancel.run(() => api.cancel(booking.id));
            if (b) onChange(b);
          }}
        >
          Sifarişi ləğv et
        </Button>
      </Wrap>
    </>
  );
}

function Closed({ booking }: { booking: Booking }) {
  const expired = booking.status === "expired";
  return (
    <>
      <PageHead title={expired ? "Saxlanma vaxtı bitdi" : "Sifariş ləğv edildi"} />
      <Wrap className="py-8">
        <Empty
          title={expired ? "Yerlər yenidən satışa çıxdı" : "Yerlər sərbəst buraxıldı"}
          action={<ButtonLink href={`/oyun/?id=${booking.match.id}`}>Yerləri yenidən seç</ButtonLink>}
        >
          {expired
            ? "Sifariş vaxtında təsdiqlənmədi. Yerlər hələ boşdursa, onları yenidən seçə bilərsiniz."
            : "İstəsəniz, başqa yer seçə bilərsiniz."}
        </Empty>
      </Wrap>
    </>
  );
}

function Summary({ booking }: { booking: Booking }) {
  return (
    <section aria-label="Sifarişin tərkibi" className="border-y-2 border-ink">
      <div className="border-b border-line py-4">
        <h2 className="text-xl font-bold">{versus(booking.match)}</h2>
        <p className="text-slate first-letter:uppercase">
          {kickoff(booking.match.kickoffAt).long}, {booking.match.venue}
        </p>
      </div>
      <table className="w-full text-left tabular-nums">
        <thead className="text-sm text-slate">
          <tr>
            <th className="py-2 font-medium">Sektor</th>
            <th className="font-medium">Sıra</th>
            <th className="font-medium">Yer</th>
            <th className="text-right font-medium">Qiymət</th>
          </tr>
        </thead>
        <tbody>
          {booking.tickets.map((t) => (
            <tr key={t.id} className="border-t border-line">
              <td className="py-2.5 font-display text-2xl">{t.sectorId}</td>
              <td className="font-display text-2xl">{t.rowLabel}</td>
              <td className="font-display text-2xl">{t.seatLabel}</td>
              <td className="text-right">{money(t.priceQepik)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink text-xl font-bold">
            <td colSpan={3} className="py-3">
              Cəmi
            </td>
            <td className="text-right">{money(booking.totalQepik)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** Milliseconds until `iso`, updated every second. Calls `onZero` once when time is up. */
function useCountdown(iso: string, onZero: () => void) {
  const end = Date.parse(iso);
  const [left, setLeft] = useState(() => end - Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      const ms = end - Date.now();
      setLeft(ms);
      if (ms <= 0) {
        clearInterval(timer);
        onZero();
      }
    }, 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the deadline restarts the clock
  }, [end]);
  return left;
}
