"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type { MatchDetail, SectorOffer } from "@/lib/contract";
import { kickoff, money } from "@/lib/format";
import { canPickSeats, isOver, saleNote, sectorNote, versus } from "@/lib/match-text";
import { useSelection } from "@/lib/selection";
import { useSession } from "@/lib/session";
import { SECTORS, TIERS, type Sector } from "@/lib/stadium";
import { useLoad } from "@/lib/use-load";
import { Icon } from "../icons";
import { StadiumMap, type Paint } from "../stadium-map";
import { ButtonLink, Empty, ErrorNotice, Loading, Notice, PageHead, SectionTitle, TextLink, Wrap } from "../ui";

export function MatchScreen() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const { api } = useSession();
  const { data: match, error, loading, reload } = useLoad(() => api.match(id), [api, id]);

  if (!match) {
    return (
      <Wrap className="py-10">
        {loading ? (
          <Loading />
        ) : error?.code === "not_found" ? (
          <Empty title="Bu oyun tapılmadı" action={<ButtonLink href="/oyunlar/">Oyunlara bax</ButtonLink>} />
        ) : (
          <ErrorNotice error={error} onRetry={reload} />
        )}
      </Wrap>
    );
  }
  const k = kickoff(match.kickoffAt);
  return (
    <>
      <PageHead title={versus(match)} back={{ href: "/oyunlar/", label: "Oyunlar" }}>
        <p className="font-medium first-letter:uppercase">{k.long}</p>
        <p>
          {match.venue}
          {match.competition && `, ${match.competition}`}
        </p>
        {isOver(match) && match.homeScore !== null && (
          <p className="mt-3 font-display text-7xl tabular-nums">
            {match.homeScore}–{match.awayScore}
          </p>
        )}
      </PageHead>
      {match.notes && (
        <Wrap className="pt-6">
          <Notice>{match.notes}</Notice>
        </Wrap>
      )}
      {match.isBookable ? (
        <SectorPicker match={match} initial={params.get("sektor")} />
      ) : (
        !isOver(match) && (
          <Wrap className="py-10">
            <Empty
              title={saleNote(match)}
              action={
                <ButtonLink href="/oyunlar/" tone="dark">
                  Digər oyunlar
                </ButtonLink>
              }
            >
              Bilet satışda olan oyunlar siyahıda “Bilet al” düyməsi ilə göstərilir.
            </Empty>
          </Wrap>
        )
      )}
    </>
  );
}

function SectorPicker({ match, initial }: { match: MatchDetail; initial: string | null }) {
  const [sector, setSector] = useState(SECTORS.some((s) => s.id === initial) ? initial : null);
  const [price, setPrice] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const picked = useSelection().seatsFor(match.id);

  const offers = new Map(match.sectors.map((s) => [s.sectorId, s]));
  const prices = [
    ...new Set(match.sectors.filter((s) => s.isOpen && s.priceQepik !== null).map((s) => s.priceQepik!)),
  ].sort((a, b) => a - b);
  // Full colour is where a seat can be bought right now, narrowed further by the chosen price.
  const paint = (s: Sector): Paint => {
    const offer = offers.get(s.id);
    return {
      fill: offer?.isOpen ? TIERS[s.t][1] : TIERS.n[1],
      ink: "#fff",
      faded: !canPickSeats(offer) || (price !== null && offer?.priceQepik !== price),
    };
  };
  const colourOf = (p: number) =>
    TIERS[SECTORS.find((s) => offers.get(s.id)?.isOpen && offers.get(s.id)?.priceQepik === p)?.t ?? "n"][1];
  const map = {
    paint,
    selected: sector,
    onSelect: setSector,
    pitch: "var(--color-pitch)",
    describe: (s: Sector) => `Sektor ${s.id}: ${sectorNote(offers.get(s.id))}`,
  };

  return (
    <Wrap className="grid gap-x-12 py-8 md:grid-cols-[1fr_20rem] md:py-12">
      <section>
        <SectionTitle
          action={
            <div className="flex gap-1">
              <ZoomButton
                label="Kiçilt"
                icon="minus"
                disabled={zoom <= 1}
                onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
              />
              <ZoomButton
                label="Böyüt"
                icon="plus"
                disabled={zoom >= 3}
                onClick={() => setZoom((z) => Math.min(3, z + 0.5))}
              />
            </div>
          }
        >
          Sektoru seçin
        </SectionTitle>
        <div role="group" aria-label="Qiymətə görə göstər" className="flex flex-wrap gap-2">
          {prices.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={price === p}
              onClick={() => setPrice(price === p ? null : p)}
              className="inline-flex min-h-10 items-center gap-2 rounded-sm border-2 border-line px-3 font-bold hover:border-slate aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
            >
              <span
                aria-hidden="true"
                className="size-4 rounded-full border border-white"
                style={{ background: colourOf(p) }}
              />
              {money(p)}
            </button>
          ))}
        </div>
        <div className="mt-5 overflow-auto text-white">
          <div style={{ width: `${zoom * 100}%` }}>
            <StadiumMap {...map} upright className="mx-auto w-full md:hidden" />
            <StadiumMap {...map} className="hidden w-full md:block" />
          </div>
        </div>
        <details className="mt-6 border-y border-line">
          <summary className="min-h-12 py-3 font-bold">Sektorların siyahısı</summary>
          <ul className="grid gap-x-8 pb-4 sm:grid-cols-2">
            {SECTORS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSector(s.id)}
                  className="flex min-h-11 w-full items-center gap-3 text-left hover:underline"
                >
                  <span className="w-12 font-display text-xl">{s.id}</span>
                  <span className="text-slate">{sectorNote(offers.get(s.id))}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
        <p className="mt-5">
          <TextLink href="/3d/">Stadiona 3D baxış</TextLink>
        </p>
      </section>
      <aside
        className="sticky bottom-[calc(4.375rem+var(--safe-bottom))] z-20 -mx-4 mt-6 border-t-2 border-ink bg-white px-4 py-4 sm:mx-0 md:bottom-auto md:top-8 md:mt-0 md:self-start md:border-t-0 md:px-0 md:py-0"
        aria-live="polite"
      >
        <SectorPanel match={match} sectorId={sector} offer={sector ? offers.get(sector) : undefined} />
        {picked.length > 0 && !sector && <p className="mt-3 font-medium">Seçilmiş yerlər: {picked.length}</p>}
      </aside>
    </Wrap>
  );
}

function ZoomButton({
  label,
  icon,
  ...rest
}: { label: string; icon: "plus" | "minus" } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-10 place-items-center rounded-sm border-2 border-line hover:border-slate disabled:opacity-40"
      {...rest}
    >
      <Icon name={icon} className="size-5" />
    </button>
  );
}

function SectorPanel({ match, sectorId, offer }: { match: MatchDetail; sectorId: string | null; offer?: SectorOffer }) {
  if (!sectorId)
    return <p className="font-medium text-slate">Boş yerlər parlaq rəngli sektorlardadır. Birinə toxunun.</p>;
  const open = canPickSeats(offer);
  return (
    <div className="flex items-center justify-between gap-4 md:block">
      <div className="flex items-center gap-4 md:block">
        <p className="font-display text-5xl leading-none md:text-8xl">
          <span className="sr-only">Sektor </span>
          {sectorId}
        </p>
        <div className="md:mt-4">
          {open && <p className="text-2xl font-bold leading-tight">{money(offer!.priceQepik!)}</p>}
          <p className={open ? "text-slate" : "max-w-[14rem] font-medium"}>
            {open ? `${offer!.available} boş yer` : sectorNote(offer)}
          </p>
        </div>
      </div>
      {open && (
        <ButtonLink href={`/yerler/?oyun=${match.id}&sektor=${sectorId}`} className="md:mt-6 md:w-full">
          Yer seç
        </ButtonLink>
      )}
    </div>
  );
}
