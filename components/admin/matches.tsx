"use client";

import { useState } from "react";
import type { Match, MatchInput, MatchStatus } from "@/lib/contract";
import { CLUB } from "@/lib/club";
import { fromBakuInput, kickoff, toBakuInput } from "@/lib/format";
import { isOver, MATCH_STATUS, versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { Button, ErrorNotice, Field, Loading, Notice, Select, TextArea, TextLink } from "../ui";
import { Table, TD } from "./shared";

const BLANK: MatchInput = {
  competition: "Premyer Liqa",
  homeTeam: CLUB.name,
  awayTeam: "",
  venue: CLUB.stadium,
  kickoffAt: null,
  status: "draft",
  homeScore: null,
  awayScore: null,
  notes: "",
};

export function MatchesAdmin() {
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.admin.matches(), [api]);
  const [editing, setEditing] = useState<{ id: string | null; input: MatchInput }>();
  const [saved, setSaved] = useState("");

  if (editing) {
    return (
      <MatchForm
        key={editing.id ?? "new"}
        {...editing}
        onClose={() => setEditing(undefined)}
        onSaved={(m) => {
          setEditing(undefined);
          setSaved(`${versus(m)} yadda saxlanıldı.`);
          void reload();
        }}
      />
    );
  }
  return (
    <div className="space-y-6">
      <Button
        onClick={() => {
          setSaved("");
          setEditing({ id: null, input: BLANK });
        }}
      >
        Yeni oyun
      </Button>
      {saved && <Notice tone="good">{saved}</Notice>}
      <ErrorNotice error={error} onRetry={reload} />
      {loading && <Loading />}
      {data && (
        <Table label="Oyunlar" head={["Oyun", "Vaxt", "Vəziyyət", "Hesab", ""]}>
          {[...data.filter((m) => !isOver(m)), ...data.filter(isOver).reverse()].map((m) => (
            <tr key={m.id}>
              <td className={`${TD} font-bold`}>{versus(m)}</td>
              <td className={`${TD} whitespace-nowrap`}>{kickoff(m.kickoffAt).long}</td>
              <td className={TD}>{MATCH_STATUS[m.status]}</td>
              <td className={`${TD} tabular-nums`}>{m.homeScore === null ? "" : `${m.homeScore}–${m.awayScore}`}</td>
              <td className={`${TD} whitespace-nowrap text-right`}>
                <TextLink href={`/idare/?b=satis&oyun=${m.id}`} className="mr-4">
                  Qiymətlər
                </TextLink>
                <Button
                  tone="outline"
                  small
                  aria-label={`${versus(m)}: dəyiş`}
                  onClick={() => {
                    setSaved("");
                    setEditing({ id: m.id, input: toInput(m) });
                  }}
                >
                  Dəyiş
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

const toInput = ({
  competition,
  homeTeam,
  awayTeam,
  venue,
  kickoffAt,
  status,
  homeScore,
  awayScore,
  notes,
}: Match): MatchInput => ({ competition, homeTeam, awayTeam, venue, kickoffAt, status, homeScore, awayScore, notes });

function MatchForm({
  id,
  input,
  onClose,
  onSaved,
}: {
  id: string | null;
  input: MatchInput;
  onClose(): void;
  onSaved(m: Match): void;
}) {
  const { api } = useSession();
  const [form, setForm] = useState(input);
  const [when, setWhen] = useState(toBakuInput(input.kickoffAt));
  const save = useAction();
  const errors = save.error?.fields ?? {};
  const text = (name: "competition" | "homeTeam" | "awayTeam" | "venue") => ({
    value: form[name],
    error: errors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: e.target.value }),
  });
  const score = (name: "homeScore" | "awayScore") => ({
    type: "number",
    inputMode: "numeric" as const,
    min: 0,
    max: 99,
    value: form[name] ?? "",
    error: errors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [name]: e.target.value === "" ? null : Number(e.target.value) }),
  });
  return (
    <form
      className="max-w-2xl space-y-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const match = await save.run(() => api.admin.saveMatch(id, { ...form, kickoffAt: fromBakuInput(when) }));
        if (match) onSaved(match);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Ev sahibi" {...text("homeTeam")} />
        <Field label="Qonaq" {...text("awayTeam")} />
        <Field label="Turnir" {...text("competition")} />
        <Field label="Stadion" {...text("venue")} />
        <Field
          label="Tarix və saat"
          type="datetime-local"
          hint="Gəncə vaxtı ilə. Hələ məlum deyilsə, boş saxlayın."
          value={when}
          error={errors.kickoffAt}
          onChange={(e) => setWhen(e.target.value)}
        />
        <Select
          label="Vəziyyət"
          value={form.status}
          error={errors.status}
          hint={form.status === "draft" ? "Qaralamanı yalnız əməkdaşlar görür." : undefined}
          onChange={(e) => setForm({ ...form, status: e.target.value as MatchStatus })}
        >
          {(Object.keys(MATCH_STATUS) as MatchStatus[]).map((s) => (
            <option key={s} value={s}>
              {MATCH_STATUS[s]}
            </option>
          ))}
        </Select>
        <Field label="Ev sahibinin qolları" {...score("homeScore")} />
        <Field label="Qonağın qolları" {...score("awayScore")} />
      </div>
      <TextArea
        label="Azarkeşlərə qeyd"
        hint="Məsələn, qapıların açılma vaxtı. Oyun səhifəsində görünür."
        value={form.notes}
        error={errors.notes}
        onChange={(e) => setForm({ ...form, notes: e.target.value })}
      />
      {save.error && !Object.keys(errors).length && <ErrorNotice error={save.error} />}
      <div className="flex gap-3">
        <Button type="submit" busy={save.busy}>
          Yadda saxla
        </Button>
        <Button tone="outline" onClick={onClose}>
          Geri
        </Button>
      </div>
    </form>
  );
}
