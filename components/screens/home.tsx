"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Booking, Match, MatchDetail, NewsItem } from "@/lib/contract";
import { CLUB } from "@/lib/club";
import { dateOnly, kickoff, money } from "@/lib/format";
import { canPickSeats, isOver, sectorNote, versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { MatchRow } from "../match-row";
import { ResponsiveStadiumMap, type Paint } from "../stadium-map";
import { ButtonLink, ErrorNotice, Loading, SectionTitle, TextLink, Wrap } from "../ui";

const OPEN: Paint = { fill: "#fff", ink: "var(--color-club)" };
const SHUT: Paint = { fill: "#3f6fca", ink: "#cfdcf5" };

export function HomeScreen() {
  const { api, user, ready } = useSession();
  const matches = useLoad(() => api.matches(), [api]);
  const news = useLoad(() => api.news(), [api]);
  const bookings = useLoad(async () => (user ? api.bookings() : []), [api, user?.id, ready]);

  const upcoming = (matches.data ?? []).filter((m) => !isOver(m) && m.status !== "cancelled");
  const next = upcoming.find((m) => m.isBookable) ?? upcoming[0];
  const detail = useLoad(async () => (next ? api.match(next.id) : undefined), [api, next?.id]);
  const mine = (bookings.data ?? []).find(
    (b) => b.status === "confirmed" && !isOver(b.match) && b.tickets.some((t) => t.status === "valid"),
  );

  return (
    <>
      {mine && <YourTicket booking={mine} />}
      {next ? <Hero match={next} detail={detail.data} /> : <HeroPlaceholder loading={matches.loading} />}
      <Wrap as="section" className="py-10 md:py-16">
        <SectionTitle action={<TextLink href="/oyunlar/">Bütün oyunlar</TextLink>}>Növbəti oyunlar</SectionTitle>
        <ErrorNotice error={matches.error} onRetry={matches.reload} />
        {matches.loading ? (
          <Loading />
        ) : (
          <ul className="border-t-2 border-ink">
            {upcoming.slice(0, 4).map((m) => (
              <MatchRow key={m.id} match={m} />
            ))}
          </ul>
        )}
      </Wrap>
      {news.data && news.data.length > 0 && <News items={news.data.slice(0, 3)} />}
      <ClubBand />
    </>
  );
}

function Hero({ match, detail }: { match: Match; detail?: MatchDetail }) {
  const router = useRouter();
  const k = kickoff(match.kickoffAt);
  const offer = (id: string) => detail?.sectors.find((s) => s.sectorId === id);
  const open = (id: string) => router.push(`/oyun/?id=${match.id}&sektor=${id}`);
  return (
    <section className="overflow-hidden bg-club text-white">
      <Wrap className="grid items-center gap-x-10 md:min-h-[38rem] md:grid-cols-[minmax(17rem,5fr)_7fr] md:py-12 lg:min-h-[42rem]">
        <div className="relative z-10 pb-10 pt-7 md:py-0">
          <h1 className="font-display text-[clamp(4.25rem,21vw,6rem)] leading-[1.02] md:text-[clamp(5rem,9.5vw,8.5rem)]">
            <span className="block">{match.homeTeam}</span>
            <span className="sr-only">–</span>
            <span className="block">{match.awayTeam}</span>
          </h1>
          <p className="mt-4 text-xl font-medium first-letter:uppercase">{k.long}</p>
          <p className="text-lg">{match.venue}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            {match.isBookable ? (
              <ButtonLink href={`/oyun/?id=${match.id}`}>Bilet al</ButtonLink>
            ) : (
              <ButtonLink href={`/oyun/?id=${match.id}`} tone="outline">
                Oyuna bax
              </ButtonLink>
            )}
            {match.isBookable && match.fromPriceQepik !== null && (
              <span className="text-lg font-medium">{money(match.fromPriceQepik)}-dan</span>
            )}
          </div>
        </div>
        <div className="px-3 pb-16 pt-4 md:px-6 md:pb-0 md:pt-0">
          <ResponsiveStadiumMap
            contours
            className="mx-auto w-full max-w-[26rem] md:max-w-none"
            // White is where a seat can be bought right now. While loading, everything on sale is white.
            paint={(s) => ((detail ? canPickSeats(offer(s.id)) : s.t !== "n") ? OPEN : SHUT)}
            describe={(s) => `Sektor ${s.id}: ${sectorNote(offer(s.id))}`}
            onSelect={match.isBookable ? open : undefined}
          />
        </div>
      </Wrap>
    </section>
  );
}

function HeroPlaceholder({ loading }: { loading: boolean }) {
  return (
    <section className="bg-club text-white">
      <Wrap className="py-16 md:py-28">
        <h1 className="font-display text-7xl leading-none md:text-9xl">{CLUB.name}</h1>
        <p className="mt-4 text-xl">{loading ? "Oyunlar yüklənir…" : "Növbəti oyun hələ elan edilməyib."}</p>
      </Wrap>
    </section>
  );
}

function YourTicket({ booking }: { booking: Booking }) {
  const count = booking.tickets.filter((t) => t.status === "valid").length;
  return (
    <Link href={`/bilet/?sifaris=${booking.id}`} className="block bg-sun text-ink hover:bg-sun-deep">
      <Wrap className="flex items-center justify-between gap-4 py-3.5">
        <span className="min-w-0">
          <span className="block font-bold">{count === 1 ? "Biletiniz hazırdır" : `${count} biletiniz hazırdır`}</span>
          <span className="block truncate text-[0.9375rem]">
            {versus(booking.match)}, {kickoff(booking.match.kickoffAt).long}
          </span>
        </span>
        <span className="shrink-0 font-bold underline decoration-2 underline-offset-4">Kodu göstər</span>
      </Wrap>
    </Link>
  );
}

function News({ items }: { items: NewsItem[] }) {
  const [lead, ...rest] = items;
  return (
    <section className="bg-mist">
      <Wrap className="py-10 md:py-16">
        <SectionTitle action={<TextLink href="/xeberler/">Bütün xəbərlər</TextLink>}>Xəbərlər</SectionTitle>
        <div className="grid gap-x-12 gap-y-6 md:grid-cols-[3fr_2fr]">
          <article>
            <h3 className="text-3xl font-bold leading-tight md:text-[2.5rem]">
              <Link
                href={`/xeber/?ad=${lead!.slug}`}
                className="decoration-sun decoration-4 underline-offset-4 hover:underline"
              >
                {lead!.title}
              </Link>
            </h3>
            <p className="mt-3 max-w-prose text-lg">{lead!.summary}</p>
            {lead!.publishedAt && <p className="mt-3 text-[0.9375rem] text-slate">{dateOnly(lead!.publishedAt)}</p>}
          </article>
          <ul className="border-t-2 border-ink">
            {rest.map((n) => (
              <li key={n.id} className="border-b border-line py-4">
                <h3 className="text-xl font-bold leading-snug">
                  <Link
                    href={`/xeber/?ad=${n.slug}`}
                    className="decoration-sun decoration-2 underline-offset-4 hover:underline"
                  >
                    {n.title}
                  </Link>
                </h3>
                <p className="mt-1 text-slate">{n.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      </Wrap>
    </section>
  );
}

function ClubBand() {
  return (
    <section className="bg-ink text-white">
      <Wrap className="grid gap-8 py-12 md:grid-cols-2 md:py-16">
        <p className="font-display text-[2.5rem] leading-[1.12] md:text-6xl">
          {CLUB.founded}-cu ildən {CLUB.city}nin komandası
        </p>
        <div className="md:self-end">
          <p className="max-w-prose text-lg">
            Klub adını şəhərin yaxınlığındakı Kəpəz dağından götürüb. Ev oyunları{" "}
            {CLUB.capacity.toLocaleString("en").replace(",", " ")} yerlik Gəncə stadionunda keçirilir.
          </p>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
            <TextLink href="/klub/">Klub haqqında</TextLink>
            <TextLink href="/3d/">Stadiona 3D baxış</TextLink>
          </div>
        </div>
      </Wrap>
    </section>
  );
}
