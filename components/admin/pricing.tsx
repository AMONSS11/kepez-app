"use client";

import { useState } from "react";
import type { SectorOffer } from "@/lib/contract";
import { money } from "@/lib/format";
import { useSession } from "@/lib/session";
import { SECTORS, TIERS } from "@/lib/stadium";
import { useAction, useLoad } from "@/lib/use-load";
import { SeatGrid, SeatLegend } from "../seat-grid";
import { StadiumMap } from "../stadium-map";
import { Button, Empty, ErrorNotice, Field, Loading, Notice } from "../ui";
import { MatchSelect, useAdminMatch } from "./shared";

export function PricingAdmin() {
  const { api } = useSession();
  const { matches, list, match, choose } = useAdminMatch();
  const [sector, setSector] = useState<string>("S4");
  const detail = useLoad(async () => (match ? api.admin.match(match.id) : undefined), [api, match?.id]);
  if (!match)
    return matches.loading ? (
      <Loading />
    ) : matches.error ? (
      <ErrorNotice error={matches.error} onRetry={matches.reload} />
    ) : (
      <Empty title="Hələ oyun yoxdur" />
    );
  const offers = new Map(detail.data?.sectors.map((s) => [s.sectorId, s]));
  const offer = offers.get(sector);
  return (
    <div className="space-y-8">
      <MatchSelect list={list} value={match.id} onChange={choose} />
      <ErrorNotice error={detail.error} onRetry={detail.reload} />
      {detail.loading && <Loading />}
      {detail.data && (
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]">
          <div className="text-white">
            <StadiumMap
              className="w-full"
              pitch="var(--color-pitch)"
              selected={sector}
              onSelect={setSector}
              paint={(s) => ({ fill: offers.get(s.id)?.isOpen ? TIERS[s.t][1] : TIERS.n[1], ink: "#fff" })}
              describe={(s) => `Sektor ${s.id}, ${describe(offers.get(s.id))}`}
            />
            <p className="mt-3 text-sm text-slate">Boz sektorlar satışa bağlıdır. Dəyişmək üçün sektora toxunun.</p>
          </div>
          {offer && (
            <SectorForm key={`${match.id}/${sector}`} matchId={match.id} offer={offer} onSaved={detail.reload} />
          )}
        </div>
      )}
      {offer &&
        (offer.total > 0 ? (
          <SeatBlocks key={`${match.id}/${sector}`} matchId={match.id} sectorId={sector} onSaved={detail.reload} />
        ) : (
          <Notice>Sektor {sector} üçün oturacaq planı yoxdur. Onu “Stadion planı” bölməsində əlavə edin.</Notice>
        ))}
    </div>
  );
}

const describe = (o?: SectorOffer) =>
  o?.isOpen && o.priceQepik !== null ? `${money(o.priceQepik)}, ${o.available} boş yer` : "bağlıdır";

function SectorForm({ matchId, offer, onSaved }: { matchId: string; offer: SectorOffer; onSaved(): Promise<void> }) {
  const { api } = useSession();
  const tier = SECTORS.find((s) => s.id === offer.sectorId)!.t;
  const [price, setPrice] = useState(String((offer.priceQepik ?? TIERS[tier][0] * 100) / 100).replace(".", ","));
  const [isOpen, setOpen] = useState(offer.isOpen);
  const [saved, setSaved] = useState(false);
  const save = useAction();
  // Fans may write 7,50 or 7.50. Anything else is refused before it is sent.
  const typed = /^\d{1,5}([.,]\d{1,2})?$/.test(price.trim())
    ? Math.round(Number(price.trim().replace(",", ".")) * 100)
    : null;
  return (
    <form
      className="space-y-4 border-t-2 border-ink pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (typed === null) return;
        const ok = await save.run(() => api.admin.setOffer(matchId, offer.sectorId, { priceQepik: typed, isOpen }));
        if (ok) {
          setSaved(true);
          await onSaved();
        }
      }}
    >
      <h2 className="font-display text-5xl leading-none">{offer.sectorId}</h2>
      <Field
        label="Qiymət, ₼"
        inputMode="decimal"
        value={price}
        onChange={(e) => {
          setPrice(e.target.value);
          setSaved(false);
        }}
        error={typed === null ? "Məsələn: 5 və ya 7,50" : save.error?.fields.priceQepik}
        hint="Artıq alınmış biletlərin qiyməti dəyişmir."
      />
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input
          type="checkbox"
          className="size-6 accent-club"
          checked={isOpen}
          onChange={(e) => {
            setOpen(e.target.checked);
            setSaved(false);
          }}
        />
        Satışa açıq
      </label>
      {save.error && !save.error.fields.priceQepik && <ErrorNotice error={save.error} />}
      <Button type="submit" busy={save.busy} disabled={typed === null}>
        Yadda saxla
      </Button>
      {saved && <Notice tone="good">Sektor {offer.sectorId} yadda saxlanıldı.</Notice>}
    </form>
  );
}

function SeatBlocks({ matchId, sectorId, onSaved }: { matchId: string; sectorId: string; onSaved(): Promise<void> }) {
  const { api } = useSession();
  const map = useLoad(() => api.admin.seatMap(matchId, sectorId), [api, matchId, sectorId]);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const save = useAction();
  const seats = map.data?.seats ?? [];
  const blocked = seats.filter((s) => s.state === "blocked");
  const picks = [...picked],
    allBlocked = picks.length > 0 && picks.every((id) => blocked.some((s) => s.id === id));

  async function apply(block: boolean) {
    const ok = await save.run(() => api.admin.setBlocks(matchId, picks, block));
    if (ok) setPicked(new Set());
    await Promise.all([map.reload(), onSaved()]);
  }
  return (
    <section className="border-t-2 border-ink pt-4">
      <h2 className="text-2xl font-bold">Sektor {sectorId}: ayrı-ayrı yerlər</h2>
      <p className="mb-4 text-slate">
        Satışa çıxmayan yerləri bağlayın: texniki yerlər, rəsmi qonaqlar.{" "}
        {blocked.length > 0 && `Bağlı yerlər: ${blocked.length}.`}
      </p>
      <div className="mb-4">
        <SeatLegend admin />
      </div>
      <ErrorNotice error={map.error ?? save.error} />
      {map.loading ? (
        <Loading />
      ) : (
        <SeatGrid
          sectorId={sectorId}
          seats={seats}
          picked={picked}
          canPick={(s) => s.state !== "taken"}
          onToggle={(s) =>
            setPicked((p) => {
              const n = new Set(p);
              if (!n.delete(s.id)) n.add(s.id);
              return n;
            })
          }
        />
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button small tone="dark" busy={save.busy} disabled={!picks.length || allBlocked} onClick={() => apply(true)}>
          Seçilənləri bağla
        </Button>
        <Button
          small
          tone="outline"
          busy={save.busy}
          disabled={!picks.length || !picks.some((id) => blocked.some((s) => s.id === id))}
          onClick={() => apply(false)}
        >
          Satışa qaytar
        </Button>
        {picks.length > 0 && <span className="text-slate">{picks.length} yer seçilib</span>}
      </div>
    </section>
  );
}
