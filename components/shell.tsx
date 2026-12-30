"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { CLUB } from "@/lib/club";
import { listenForBackButton, styleSystemBars } from "@/lib/native";
import { useSession } from "@/lib/session";
import { Icon, type IconName } from "./icons";
import { Wrap } from "./ui";

const LINKS: { href: string; label: string; icon: IconName; covers: string[] }[] = [
  { href: "/", label: "Əsas", icon: "home", covers: ["/"] },
  { href: "/oyunlar/", label: "Oyunlar", icon: "calendar", covers: ["/oyunlar", "/oyun", "/yerler"] },
  { href: "/biletlerim/", label: "Biletlərim", icon: "ticket", covers: ["/biletlerim", "/bilet", "/sifaris"] },
  { href: "/klub/", label: "Klub", icon: "peak", covers: ["/klub", "/xeberler", "/xeber"] },
];

/** Pages with their own bar at the bottom, where the main navigation would be in the way. */
const FOCUSED = ["/yerler", "/sifaris", "/bilet", "/yoxlama"];

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Kəpəz FK, əsas səhifə">
      <span className="rounded-sm bg-sun px-2 pb-0.5 pt-1 font-display text-2xl leading-none text-ink">
        {CLUB.name}
      </span>
      <span className="font-medium">Futbol Klubu</span>
    </Link>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  // The address can come with or without its last slash, depending on how the page was opened.
  const path = `/${usePathname().split("/").filter(Boolean).join("/")}`;
  const router = useRouter();
  const { user, ready, can } = useSession();
  useEffect(() => listenForBackButton(() => router.back()), [router]);
  useEffect(styleSystemBars, []);

  if (path === "/3d") return children; // The 3D view fills the whole screen.

  const focused = FOCUSED.includes(path);
  const staff = can("bookings.read", "matches.manage", "reports.read", "users.manage");
  const top =
    "inline-flex min-h-11 items-center px-3 font-medium hover:underline underline-offset-8 decoration-2 decoration-sun aria-[current=page]:underline";

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-sun focus:p-3 focus:font-bold focus:text-ink"
      >
        Əsas məzmuna keç
      </a>
      <div className="bg-club pt-(--safe-top) text-white">
        <Wrap className="flex min-h-16 items-center justify-between gap-4">
          <Wordmark />
          <nav aria-label="Əsas bölmələr" className="hidden items-center md:flex">
            {LINKS.slice(1).map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={top}
                aria-current={l.covers.includes(path) ? "page" : undefined}
              >
                {l.label}
              </Link>
            ))}
            {can("gate.scan") && (
              <Link href="/yoxlama/" className={top} aria-current={path === "/yoxlama" ? "page" : undefined}>
                Yoxlama
              </Link>
            )}
            {staff && (
              <Link href="/idare/" className={top} aria-current={path === "/idare" ? "page" : undefined}>
                İdarə
              </Link>
            )}
          </nav>
          <Link
            href="/hesab/"
            aria-current={path === "/hesab" ? "page" : undefined}
            className="inline-flex min-h-11 items-center gap-2 font-medium hover:underline"
          >
            <Icon name="person" />
            <span className={ready ? "" : "invisible"}>{user ? "Hesab" : "Daxil ol"}</span>
          </Link>
        </Wrap>
      </div>
      <DemoStrip />
      <main id="content" className={`flex-1 ${focused ? "" : "pb-[calc(4.5rem+var(--safe-bottom))] md:pb-0"}`}>
        {children}
      </main>
      {!focused && (
        <nav
          aria-label="Əsas bölmələr"
          className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-white pb-(--safe-bottom) md:hidden"
        >
          <ul className="grid grid-cols-4">
            {LINKS.map((l) => {
              const current = l.covers.includes(path);
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={current ? "page" : undefined}
                    className={`flex min-h-[4.25rem] flex-col items-center justify-center gap-1 border-t-4 text-[0.8125rem] font-medium ${current ? "border-club text-club" : "border-transparent text-slate"}`}
                  >
                    <Icon name={l.icon} />
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}

function DemoStrip() {
  const { api, restartDemo } = useSession();
  if (api.mode !== "demo") return null;
  return (
    <div className="bg-ink text-white">
      <Wrap className="flex items-center justify-between gap-4 py-2 text-sm">
        <p>
          <strong>Demo rejimi.</strong> Məlumatlar nümunədir.
        </p>
        <button
          type="button"
          onClick={restartDemo}
          className="min-h-6 shrink-0 font-medium underline underline-offset-4"
        >
          Sıfırla
        </button>
      </Wrap>
    </div>
  );
}
