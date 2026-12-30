"use client";

import type { SectorReport } from "@/lib/contract";
import { money } from "@/lib/format";
import { useSession } from "@/lib/session";
import { saveFile } from "@/lib/save-file";
import { useAction, useLoad } from "@/lib/use-load";
import { Icon } from "../icons";
import { StadiumMap } from "../stadium-map";
import { Button, Empty, ErrorNotice, Loading, SectionTitle } from "../ui";
import { MatchSelect, Table, TD, useAdminMatch } from "./shared";

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** Five steps from pale to deep blue. Sectors without a seat plan stay grey. */
const STEPS = ["#d5e1f8", "#9fbaec", "#6690da", "#2f66c6", "#083384"];
function heat(s: SectorReport | undefined) {
  if (!s?.total) return { fill: "#eceff5", ink: "#7a86a3" };
  const step = s.sold ? Math.min(4, Math.floor((s.sold / s.total) * 5)) : 0;
  return { fill: STEPS[step]!, ink: step < 2 ? "var(--color-ink)" : "#fff" };
}

export function Overview() {
  const { api } = useSession();
  const { matches, list, match, choose } = useAdminMatch();
  const report = useLoad(async () => (match ? api.admin.report(match.id) : undefined), [api, match?.id]);
  const exporting = useAction();

  if (!match)
    return matches.loading ? (
      <Loading />
    ) : matches.error ? (
      <ErrorNotice error={matches.error} onRetry={matches.reload} />
    ) : (
      <Empty title="Hələ oyun yoxdur" />
    );
  const r = report.data;
  const planned = (r?.sectors ?? []).filter((s) => s.total > 0);
  const capacity = planned.reduce((n, s) => n + s.total, 0);
  const bySector = new Map(r?.sectors.map((s) => [s.sectorId, s]));

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <MatchSelect list={list} value={match.id} onChange={choose} />
        <Button
          tone="outline"
          busy={exporting.busy}
          onClick={() =>
            exporting.run(async () => saveFile("sifarisler.csv", "text/csv", await api.admin.bookingsCsv(match.id)))
          }
        >
          <Icon name="download" className="size-5" />
          Sifarişləri yüklə
        </Button>
      </div>
      <ErrorNotice error={report.error ?? exporting.error} onRetry={report.error && report.reload} />
      {!r ? (
        report.loading && <Loading />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px border-y-2 border-ink bg-line lg:grid-cols-4">
            <Figure
              name="Satılmış bilet"
              value={String(r.tickets.sold)}
              note={`${capacity} yerin ${share(r.tickets.sold, capacity)}%-i`}
            />
            <Figure
              name={r.match.status === "on_sale" || r.match.isBookable ? "Satışın məbləği" : "Yekun məbləğ"}
              value={money(r.revenueQepik)}
              note={`${r.bookings.confirmed} sifariş`}
            />
            <Figure
              name="Stadiona giriş"
              value={String(r.tickets.used)}
              note={`satılmışın ${share(r.tickets.used, r.tickets.sold)}%-i`}
            />
            <Figure
              name="Gözləyən sifariş"
              value={String(r.bookings.awaitingPayment + r.bookings.held)}
              note={`${r.bookings.awaitingPayment} ödəniş gözləyir`}
            />
          </dl>
          <section>
            <SectionTitle>Sektorların dolması</SectionTitle>
            <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <StadiumMap
                  className="w-full text-line"
                  pitch="#fff"
                  paint={(s) => heat(bySector.get(s.id))}
                  describe={(s) => s.id}
                />
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" aria-hidden="true">
                  <span className="flex items-center gap-1.5">
                    0%{" "}
                    {STEPS.map((c) => (
                      <span key={c} className="h-4 w-7" style={{ background: c }} />
                    ))}{" "}
                    100%
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-4" style={{ background: "#eceff5" }} />
                    Planı yoxdur
                  </span>
                </div>
              </div>
              {planned.length ? (
                <Table
                  narrow
                  label="Sektorlar üzrə satış"
                  head={["Sektor", "Satılıb", "Saxlanılır", "Bağlı", "Giriş", "Məbləğ"]}
                >
                  {planned.map((s) => (
                    <tr key={s.sectorId} className="tabular-nums">
                      <td className={`${TD} font-display text-2xl`}>{s.sectorId}</td>
                      <td className={TD}>
                        <span className="font-bold">{s.sold}</span> / {s.total}
                        <span aria-hidden="true" className="mt-1 block h-1.5 w-20 bg-mist">
                          <span className="block h-full bg-club" style={{ width: `${share(s.sold, s.total)}%` }} />
                        </span>
                      </td>
                      <td className={TD}>{s.reserved}</td>
                      <td className={TD}>{s.blocked}</td>
                      <td className={TD}>{s.used}</td>
                      <td className={`${TD} whitespace-nowrap`}>{money(s.revenueQepik)}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty title="Oturacaq planı olan sektor yoxdur">
                  Stadion planı bölməsində sektorlara yer əlavə edin.
                </Empty>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Figure({ name, value, note }: { name: string; value: string; note: string }) {
  return (
    <div className="bg-white px-3 py-5 odd:pl-0 lg:px-5 lg:odd:pl-5 lg:first:pl-0">
      <dt className="text-slate">{name}</dt>
      <dd>
        <span className="block font-display text-4xl leading-tight tabular-nums md:text-5xl">{value}</span>
        <span className="text-sm text-slate">{note}</span>
      </dd>
    </div>
  );
}
