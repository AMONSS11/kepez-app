"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Permission } from "@/lib/contract";
import { useSession } from "@/lib/session";
import { SignInFirst } from "../sign-in-first";
import { ButtonLink, Empty, Loading, PageHead, Wrap } from "../ui";
import { BookingsAdmin } from "./bookings";
import { JournalAdmin } from "./journal";
import { MatchesAdmin } from "./matches";
import { NewsAdmin } from "./news";
import { Overview } from "./overview";
import { PricingAdmin } from "./pricing";
import { StadiumAdmin } from "./stadium";
import { UsersAdmin } from "./users";

const SECTIONS: { id: string; label: string; needs: Permission; View: () => React.ReactNode }[] = [
  { id: "panel", label: "Hesabat", needs: "reports.read", View: Overview },
  { id: "sifarisler", label: "Sifarişlər", needs: "bookings.read", View: BookingsAdmin },
  { id: "oyunlar", label: "Oyunlar", needs: "matches.manage", View: MatchesAdmin },
  { id: "satis", label: "Qiymət və yerlər", needs: "matches.manage", View: PricingAdmin },
  { id: "stadion", label: "Stadion planı", needs: "stadium.manage", View: StadiumAdmin },
  { id: "xeberler", label: "Xəbərlər", needs: "news.manage", View: NewsAdmin },
  { id: "istifadeciler", label: "İstifadəçilər", needs: "users.manage", View: UsersAdmin },
  { id: "jurnal", label: "Jurnal", needs: "users.manage", View: JournalAdmin },
];

export function AdminScreen() {
  const { user, ready, can } = useSession();
  const wanted = useSearchParams().get("b");
  if (!ready) return <Loading />;
  if (!user) return <SignInFirst title="İdarə paneli" />;
  const allowed = SECTIONS.filter((s) => can(s.needs));
  const current = allowed.find((s) => s.id === wanted) ?? allowed[0];
  if (!current) {
    return (
      <>
        <PageHead title="İdarə paneli" />
        <Wrap className="py-10">
          <Empty title="Bu bölmə klub əməkdaşları üçündür" action={<ButtonLink href="/">Əsas səhifə</ButtonLink>} />
        </Wrap>
      </>
    );
  }
  return (
    <div className="md:grid md:min-h-[calc(100dvh-7rem)] md:grid-cols-[14rem_1fr]">
      <nav
        aria-label="İdarə bölmələri"
        className="overflow-x-auto border-b-2 border-ink bg-mist md:overflow-visible md:border-b-0 md:py-6"
      >
        <ul className="flex w-max md:block md:w-auto">
          {allowed.map((s) => (
            <li key={s.id}>
              <Link
                href={`/idare/?b=${s.id}`}
                aria-current={s === current ? "page" : undefined}
                className="flex min-h-12 items-center border-b-4 border-transparent px-4 font-medium hover:bg-white aria-[current=page]:border-club aria-[current=page]:bg-white aria-[current=page]:font-bold md:border-b-0 md:border-l-4 md:px-6"
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 px-4 py-6 md:px-10 md:py-8">
        <h1 className="mb-6 font-display text-4xl">{current.label}</h1>
        <current.View />
      </div>
    </div>
  );
}
