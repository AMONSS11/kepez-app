"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { Seat } from "@/lib/contract";
import { money } from "@/lib/format";
import { versus } from "@/lib/match-text";
import { useSelection } from "@/lib/selection";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { SeatGrid, SeatLegend } from "../seat-grid";
import { StadiumMap } from "../stadium-map";
import { Button, ButtonLink, Empty, ErrorNotice, Loading, Notice, PageHead, Wrap } from "../ui";

export function SeatsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const matchId = params.get("oyun") ?? "",
    sectorId = params.get("sektor") ?? "";
  const { api, user } = useSession();
  const selection = useSelection();
  const picked = selection.seatsFor(matchId);
  const pickedIds = useMemo(() => new Set(picked.map((s) => s.id)), [picked]);
  const [atLimit, setAtLimit] = useState(false);
  const hold = useAction();

  const page = useLoad(async () => {
    const [match, map, settings] = await Promise.all([
      api.match(matchId),
      api.seatMap(matchId, sectorId),
      api.settings(),
    ]);
    return { match, map, settings };
  }, [api, matchId, sectorId]);

  if (!page.data) {
    return (
      <Wrap className="py-10">
        {page.loading ? (
          <Loading label="Yerlər yüklənir…" />
        ) : page.error?.code === "not_found" ? (
          <Empty title="Bu sektor tapılmadı" action={<ButtonLink href="/oyunlar/">Oyunlara bax</ButtonLink>} />
        ) : (
          <ErrorNotice error={page.error} onRetry={page.reload} />
        )}
      </Wrap>
    );
  }
  const { match, map, settings } = page.data;
  const total = picked.reduce((sum, s) => sum + s.priceQepik, 0);
  const back = { href: `/oyun/?id=${matchId}&sektor=${sectorId}`, label: versus(match) };

  function toggle(seat: Seat) {
    hold.clear();
    const adding = !pickedIds.has(seat.id);
    if (adding && picked.length >= settings.maxSeatsPerMatch) return setAtLimit(true);
    setAtLimit(false);
    selection.toggle(matchId, {
      id: seat.id,
      sectorId,
      rowLabel: seat.rowLabel,
      seatLabel: seat.seatLabel,
      priceQepik: map.priceQepik ?? 0,
    });
  }

  async function goOn() {
    if (!user) return router.push(`/hesab/?qayit=${encodeURIComponent(`/yerler/?oyun=${matchId}&sektor=${sectorId}`)}`);
    const booking = await hold.run(async () => {
      try {
        return await api.hold(
          matchId,
          picked.map((s) => s.id),
        );
      } catch (e) {
        // Someone was faster: drop those seats and show the current map.
        const gone = (e as { seatIds?: number[] }).seatIds ?? [];
        if (gone.length) {
          selection.drop(gone);
          void page.reload();
        }
        throw e;
      }
    });
    if (booking) {
      selection.clear();
      router.replace(`/sifaris/?id=${booking.id}`);
    }
  }

  return (
    <>
      <PageHead title={`Sektor ${sectorId}`} back={back}>
        <p>{map.priceQepik !== null && `Hər yer ${money(map.priceQepik)}`}</p>
      </PageHead>
      <Wrap className="py-6 pb-44 md:py-10 md:pb-40">
        {!map.isOpen || !match.isBookable ? (
          <Empty title="Bu sektor satışda deyil" action={<ButtonLink href={back.href}>Başqa sektor seç</ButtonLink>} />
        ) : !map.seats.length ? (
          <Empty
            title="Oturacaq planı hələ əlavə edilməyib"
            action={<ButtonLink href={back.href}>Başqa sektor seç</ButtonLink>}
          >
            Klub bu sektorun planını təqdim etdikdən sonra yer seçmək mümkün olacaq.
          </Empty>
        ) : (
          <>
            <div className="mb-6 flex items-center justify-between gap-6">
              <div className="space-y-3">
                <SeatLegend />
                <p className="text-[0.9375rem] text-slate">
                  Sıra və yer nömrələri ilkindir, klub onları dəqiqləşdirəcək.
                </p>
              </div>
              <StadiumMap
                className="w-28 shrink-0 text-line md:w-44"
                selected={sectorId}
                describe={(s) => s.id}
                paint={() => ({ fill: "var(--color-line)", ink: "transparent" })}
              />
            </div>
            <SeatGrid sectorId={sectorId} seats={map.seats} picked={pickedIds} onToggle={toggle} />
          </>
        )}
      </Wrap>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-white pb-(--safe-bottom)">
        <Wrap className="py-3.5">
          {atLimit && (
            <Notice className="mb-3">Bir oyun üçün ən çox {settings.maxSeatsPerMatch} yer seçmək olar.</Notice>
          )}
          <div className={hold.error ? "mb-3" : ""}>
            <ErrorNotice error={hold.error} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div aria-live="polite" className="min-w-0">
              {picked.length ? (
                <>
                  <p className="text-2xl font-bold leading-tight tabular-nums">{money(total)}</p>
                  <p className="truncate text-[0.9375rem] text-slate">
                    {picked.map((s) => `${s.sectorId} ${s.rowLabel}/${s.seatLabel}`).join(", ")}
                  </p>
                </>
              ) : (
                <p className="font-medium text-slate">Boş yerlərə toxunun</p>
              )}
            </div>
            <Button disabled={!picked.length} busy={hold.busy} onClick={goOn} className="shrink-0">
              {user || !picked.length ? "Davam et" : "Daxil ol və davam et"}
            </Button>
          </div>
        </Wrap>
      </div>
    </>
  );
}
