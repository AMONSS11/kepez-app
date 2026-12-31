"use client";

import { isOver } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { MatchRow } from "../match-row";
import { Empty, ErrorNotice, Loading, PageHead, SectionTitle, Wrap } from "../ui";

export function MatchesScreen() {
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.matches(), [api]);
  const upcoming = (data ?? []).filter((m) => !isOver(m));
  const played = (data ?? []).filter(isOver).reverse();
  return (
    <>
      <PageHead title="Oyunlar" />
      <Wrap className="space-y-12 py-8 md:py-12">
        <ErrorNotice error={error} onRetry={reload} />
        {loading && <Loading />}
        {data && !data.length && (
          <Empty title="Hələ oyun elan edilməyib">Təqvim açıqlananda oyunlar burada görünəcək.</Empty>
        )}
        {upcoming.length > 0 && (
          <section>
            <SectionTitle>Gələcək oyunlar</SectionTitle>
            <ul className="border-t-2 border-ink">
              {upcoming.map((m) => (
                <MatchRow key={m.id} match={m} />
              ))}
            </ul>
          </section>
        )}
        {played.length > 0 && (
          <section>
            <SectionTitle>Nəticələr</SectionTitle>
            <ul className="border-t-2 border-ink">
              {played.map((m) => (
                <MatchRow key={m.id} match={m} />
              ))}
            </ul>
          </section>
        )}
      </Wrap>
    </>
  );
}
