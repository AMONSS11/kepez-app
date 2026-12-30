"use client";
import { useState } from "react";
import { SECTORS, TIERS, LAYOUTS } from "../lib/stadium";

const btn = "rounded bg-[#ffd200] px-4 py-2 font-bold text-[#071d4a]";

export default function Page() {
  const [zoom, setZoom] = useState(1);
  const [id, setId] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const sector = SECTORS.find((s) => s.id === id);
  const layout = LAYOUTS[id];
  const total = picked.reduce((sum, k) => sum + TIERS[SECTORS.find((s) => s.id === k.split(":")[0])!.t][0], 0);
  const toggle = (k: string) => setPicked((p) => p.includes(k) ? p.filter((x) => x !== k) : [...p, k]);

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 pb-24">
      <h1 className="text-2xl font-black text-[#ffd200]">Kəpəz FK – Qarabağ FK</h1>
      <p>Gəncə Şəhər Stadionu. Tarix: təyin ediləcək</p>
      <a href="#map" className={btn + " inline-block"}>BİLET AL</a>
      <div className="flex flex-wrap gap-3">
        {(["r", "g", "d", "l"] as const).map((t) => (
          <span key={t} className="rounded bg-white px-2 font-bold" style={{ color: TIERS[t][1] }}>● {TIERS[t][0]} ₼</span>
        ))}
      </div>
      <div className="flex gap-2">
        <button className={btn} aria-label="Kiçilt" onClick={() => setZoom((z) => Math.max(1, z - 0.5))}>−</button>
        <button className={btn} aria-label="Böyüt" onClick={() => setZoom((z) => Math.min(4, z + 0.5))}>+</button>
      </div>
      <div id="map" className="overflow-auto rounded bg-white">
        <svg viewBox="0 0 1000 700" style={{ width: `${zoom * 100}%` }}>
          <rect x="170" y="155" width="660" height="390" fill="#2f8f3a" stroke="#fff" />
          <path d="M500 155V545" stroke="#fff" strokeWidth="3" />
          {SECTORS.map((s) => (
            <g key={s.id} role="button" tabIndex={0} onClick={() => setId(s.id)} onKeyDown={(e) => e.key === "Enter" && setId(s.id)} className="cursor-pointer">
              <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={TIERS[s.t][1]} stroke={id === s.id ? "#ffd200" : "#fff"} strokeWidth={id === s.id ? 6 : 1} />
              <text x={s.x + s.w / 2} y={s.y + s.h / 2 + 7} textAnchor="middle" fill="#fff" fontSize="20" fontWeight="700">{s.id}</text>
            </g>
          ))}
        </svg>
      </div>
      {sector && (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">Sektor {id}: {TIERS[sector.t][0] ? `${TIERS[sector.t][0]} ₼` : "satışda deyil"}</h2>
          {layout ? (<>
            <p>{layout.join("").split("o").length - 1} yer</p>
            <div className="overflow-auto">
              {layout.map((row, r) => (
                <div key={r} className="flex w-max">
                  {[...row].map((c, n) => c === "o" ? (
                    <button key={n} aria-label={`Yer ${r + 1}-${n + 1}`} aria-pressed={picked.includes(`${id}:${r}:${n}`)} onClick={() => toggle(`${id}:${r}:${n}`)}
                      className={"m-0.5 h-6 w-6 rounded-full " + (picked.includes(`${id}:${r}:${n}`) ? "bg-yellow-300" : "bg-green-500")} />
                  ) : <span key={n} className="m-0.5 h-6 w-6" />)}
                </div>
              ))}
            </div>
          </>) : <p>Bu sektorun oturacaq sxemi hələ əlavə edilməyib.</p>}
        </section>
      )}
      <footer className="fixed inset-x-0 bottom-0 bg-white p-4 font-bold text-[#071d4a]">Seçildi: {picked.length} yer. Cəmi: {total} ₼</footer>
    </main>
  );
}
