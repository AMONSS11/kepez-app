"use client";

import { useState } from "react";
import type { SectorSummary } from "@/lib/api/types";
import { useSession } from "@/lib/session";
import { planSeats } from "@/lib/stadium";
import { useAction, useLoad } from "@/lib/use-load";
import { StadiumMap } from "../stadium-map";
import { Button, ErrorNotice, Loading, Notice, TextArea } from "../ui";

export function StadiumAdmin() {
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.admin.sectors(), [api]);
  const [sector, setSector] = useState("E1");
  const byId = new Map(data?.map((s) => [s.id, s]));
  const chosen = byId.get(sector);
  if (!data) return loading ? <Loading /> : <ErrorNotice error={error} onRetry={reload} />;
  const missing = data.filter((s) => !s.seatCount).length;
  return (
    <div className="space-y-6">
      <p className="max-w-prose">
        {missing
          ? `Oturacaq planı olmayan sektorlar: ${missing}. Planı olmayan sektora bilet satmaq olmur.`
          : "Bütün sektorların oturacaq planı var."}
      </p>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]">
        <StadiumMap
          className="w-full text-line"
          selected={sector}
          onSelect={setSector}
          paint={(s) =>
            byId.get(s.id)?.seatCount
              ? { fill: "var(--color-club)", ink: "#fff" }
              : { fill: "var(--color-line)", ink: "var(--color-ink)" }
          }
          describe={(s) =>
            `Sektor ${s.id}, ${byId.get(s.id)?.seatCount ? `${byId.get(s.id)!.seatCount} yer` : "planı yoxdur"}`
          }
        />
        {chosen && <PlanForm key={chosen.id} sector={chosen} onSaved={reload} />}
      </div>
    </div>
  );
}

function PlanForm({ sector, onSaved }: { sector: SectorSummary; onSaved(): Promise<void> }) {
  const { api } = useSession();
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(0);
  const save = useAction();
  const rows = text
    .split("\n")
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  const valid = rows.length > 0 && rows.every((r) => /^[o.]+$/.test(r));
  const seats = valid ? planSeats(rows) : [];
  return (
    <form
      className="space-y-4 border-t-2 border-ink pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const done = await save.run(() => api.admin.setPlan(sector.id, rows));
        if (done) {
          setSaved(done.seatCount);
          setText("");
          await onSaved();
        }
      }}
    >
      <h2 className="font-display text-5xl leading-none">{sector.id}</h2>
      <p>
        {sector.seatCount
          ? `Hazırda ${sector.seatCount} yer var. Yeni plan köhnəni əvəz edəcək.`
          : "Bu sektorun planı yoxdur."}
      </p>
      <TextArea
        label="Oturacaq planı"
        rows={7}
        spellCheck={false}
        autoCapitalize="off"
        className="font-medium"
        placeholder={"oooooo..oooooo\noooooo..oooooo\noooooooooooooo"}
        value={text}
        error={text && !valid ? "Yalnız o hərfi və nöqtə yazın." : save.error?.fields.rows}
        hint="Hər sətir bir sıradır. o yer, nöqtə isə boşluqdur. Klubun rəsmi planına uyğun doldurun."
        onChange={(e) => {
          setText(e.target.value);
          setSaved(0);
        }}
      />
      {seats.length > 0 && (
        <div className="overflow-x-auto border border-line p-3" aria-label="Planın görünüşü" role="img">
          {rows.map((r, i) => (
            <div key={i} className="flex w-max gap-0.5 pb-0.5">
              {[...r].map((c, j) => (
                <span key={j} className={`size-3 rounded-sm ${c === "o" ? "bg-club" : ""}`} />
              ))}
            </div>
          ))}
        </div>
      )}
      {save.error && !save.error.fields.rows && <ErrorNotice error={save.error} />}
      <Button type="submit" busy={save.busy} disabled={!seats.length}>
        {seats.length ? `${seats.length} yeri yadda saxla` : "Planı yadda saxla"}
      </Button>
      {saved > 0 && (
        <Notice tone="good">
          Sektor {sector.id}: {saved} yer əlavə edildi.
        </Notice>
      )}
    </form>
  );
}
