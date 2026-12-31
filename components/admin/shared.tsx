"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { Match } from "@/lib/contract";
import { kickoff } from "@/lib/format";
import { versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { Select } from "../ui";

/** The match chosen in one admin section stays chosen in the next. */
export function useAdminMatch() {
  const { api } = useSession();
  const router = useRouter(),
    params = useSearchParams();
  const matches = useLoad(() => api.admin.matches(), [api]);
  const list = matches.data ?? [];
  const match =
    list.find((m) => m.id === params.get("oyun")) ?? list.find((m) => m.status === "on_sale") ?? list.at(-1);
  const choose = (id: string) => router.replace(`/idare/?b=${params.get("b") ?? "panel"}&oyun=${id}`);
  return { matches, list, match, choose };
}

export function MatchSelect({ list, value, onChange }: { list: Match[]; value: string; onChange(id: string): void }) {
  return (
    <Select label="Oyun" value={value} onChange={(e) => onChange(e.target.value)} className="max-w-md">
      {list.map((m) => (
        <option key={m.id} value={m.id}>
          {versus(m)}, {kickoff(m.kickoffAt).short}
        </option>
      ))}
    </Select>
  );
}

const TH = "whitespace-nowrap px-3 py-2.5 text-left text-sm font-medium text-slate first:pl-0";
export const TD = "px-3 py-3 align-middle first:pl-0";

export function Table({
  head,
  children,
  label,
  narrow = false,
}: {
  head: React.ReactNode[];
  children: React.ReactNode;
  label: string;
  narrow?: boolean;
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <table
        className={`w-full border-t-2 border-ink ${narrow ? "min-w-[30rem]" : "min-w-[40rem]"}`}
        aria-label={label}
      >
        <thead>
          <tr className="border-b border-line">
            {head.map((h, i) => (
              <th key={i} scope="col" className={TH}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line">{children}</tbody>
      </table>
    </div>
  );
}
