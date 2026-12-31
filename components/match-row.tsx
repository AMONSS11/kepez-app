import Link from "next/link";
import type { Match } from "@/lib/contract";
import { kickoff, money } from "@/lib/format";
import { isOver, saleNote, versus } from "@/lib/match-text";
import { ButtonLink } from "./ui";

/** One line of the fixture list: when, who, and what you can do about it. */
export function MatchRow({ match }: { match: Match }) {
  const k = kickoff(match.kickoffAt);
  const href = `/oyun/?id=${match.id}`;
  return (
    <li className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-x-4 border-b border-line py-4 md:grid-cols-[5rem_1fr_auto] md:gap-x-8 md:py-5">
      <div className="text-center leading-none">
        {k.known ? (
          <>
            <span className="block font-display text-4xl md:text-5xl">{k.day}</span>
            <span className="mt-1.5 block text-sm font-medium">{k.month}</span>
          </>
        ) : (
          <span className="block text-sm font-medium leading-tight">Tezliklə</span>
        )}
      </div>
      <div className="min-w-0">
        <Link
          href={href}
          className="block text-xl font-bold leading-snug decoration-sun decoration-2 underline-offset-4 hover:underline md:text-2xl"
        >
          {versus(match)}
        </Link>
        <p className="mt-0.5 text-[0.9375rem] text-slate">
          {k.known ? `${k.weekday}, ${k.time}, ${match.venue}` : match.venue}
        </p>
      </div>
      <div className="text-right">
        {isOver(match) && match.homeScore !== null ? (
          <span className="font-display text-4xl tabular-nums">
            {match.homeScore}–{match.awayScore}
          </span>
        ) : match.isBookable ? (
          <>
            <ButtonLink href={href} small aria-label={`${versus(match)}: bilet al`}>
              Bilet al
            </ButtonLink>
            {match.fromPriceQepik !== null && (
              <span className="mt-1 block text-sm text-slate">{money(match.fromPriceQepik)}-dan</span>
            )}
          </>
        ) : (
          <span className="block max-w-[7rem] text-sm font-medium text-slate">{saleNote(match)}</span>
        )}
      </div>
    </li>
  );
}
