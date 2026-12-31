"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Match, ScanOutcome } from "@/lib/contract";
import { kickoff, shortDateTime } from "@/lib/format";
import { isOver, SCAN_TEXT, versus } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { useQrCamera, type CameraState } from "@/lib/use-qr-camera";
import { Icon } from "../icons";
import { SignInFirst } from "../sign-in-first";
import {
  Button,
  ButtonLink,
  Empty,
  ErrorNotice,
  Field,
  Loading,
  Notice,
  PageHead,
  SectionTitle,
  Select,
  Wrap,
} from "../ui";

export function GateScreen() {
  const { api, user, ready, can } = useSession();
  const matches = useLoad(() => api.matches(), [api]);
  if (!ready) return <Loading />;
  if (!user) return <SignInFirst title="Bilet yoxlaması" />;
  if (!can("gate.scan")) {
    return (
      <>
        <PageHead title="Bilet yoxlaması" />
        <Wrap className="py-10">
          <Empty title="Bu bölmə qapı nəzarətçiləri üçündür" action={<ButtonLink href="/">Əsas səhifə</ButtonLink>}>
            İcazə lazımdırsa, klubun admininə müraciət edin.
          </Empty>
        </Wrap>
      </>
    );
  }
  const open = (matches.data ?? []).filter(
    (m) => !isOver(m) && m.status !== "cancelled" && (m.isBookable || m.status === "sales_closed"),
  );
  if (!matches.data)
    return (
      <Wrap className="py-10">
        {matches.loading ? <Loading /> : <ErrorNotice error={matches.error} onRetry={matches.reload} />}
      </Wrap>
    );
  if (!open.length)
    return (
      <>
        <PageHead title="Bilet yoxlaması" />
        <Wrap className="py-10">
          <Empty title="Yoxlanacaq oyun yoxdur">Bilet satılan oyun olanda burada görünəcək.</Empty>
        </Wrap>
      </>
    );
  return <Scanner matches={open} />;
}

const REPEAT_AFTER = 4000; // The camera sees the same code many times a second.

function Scanner({ matches }: { matches: Match[] }) {
  const { api } = useSession();
  const [matchId, setMatchId] = useState(matches[0]!.id);
  const [gate, setGate] = useState("");
  const [camera, setCamera] = useState(false);
  const [typed, setTyped] = useState("");
  const [outcome, setOutcome] = useState<ScanOutcome>();
  const check = useAction();
  const log = useLoad(() => api.scanLog(matchId), [api, matchId]);
  const last = useRef({ code: "", at: 0 });
  const typing = useRef<HTMLInputElement>(null);
  const working = useRef(false);

  useEffect(() => {
    try {
      setGate(localStorage.getItem("kepez.gate") ?? "");
    } catch {
      /* not remembered */
    }
  }, []);
  const rememberGate = (name: string) => {
    setGate(name);
    try {
      localStorage.setItem("kepez.gate", name);
    } catch {
      /* not remembered */
    }
  };

  async function submit(code: string) {
    if (working.current) return;
    working.current = true;
    const result = await check.run(() => api.scan({ code, matchId, gate }));
    working.current = false;
    if (!result) return;
    setOutcome(result);
    navigator.vibrate?.(result.result === "accepted" ? 80 : [120, 80, 120, 80, 120]);
    void log.reload();
  }
  const { video, state } = useQrCamera(camera, (code) => {
    const now = Date.now();
    if (code === last.current.code && now - last.current.at < REPEAT_AFTER) {
      last.current.at = now;
      return;
    }
    last.current = { code, at: now };
    void submit(code);
  });

  const entered = (log.data ?? []).filter((e) => e.result === "accepted").length;
  return (
    <>
      <div className="bg-club text-white">
        <Wrap className="flex items-center justify-between gap-4 py-3">
          <div>
            <h1 className="font-display text-3xl leading-tight">Bilet yoxlaması</h1>
            <p className="font-medium">
              {versus(matches.find((m) => m.id === matchId)!)}
              {gate && `, ${gate}`}
            </p>
          </div>
          <Link href="/" className="min-h-11 content-center font-medium underline underline-offset-4">
            Bağla
          </Link>
        </Wrap>
      </div>
      <Outcome outcome={outcome} busy={check.busy} />
      <Wrap className="grid gap-x-12 gap-y-8 py-6 md:grid-cols-2 md:py-10">
        <section className="space-y-5">
          <ErrorNotice error={check.error} />
          <div className={camera ? "" : "hidden"}>
            <video
              ref={video}
              muted
              playsInline
              aria-label="Kamera görüntüsü"
              className={`aspect-square w-full bg-ink object-cover ${state === "on" ? "" : "hidden"}`}
            />
          </div>
          <CameraNote state={state} />
          <Button
            className="w-full"
            tone={camera ? "outline" : "primary"}
            onClick={() => {
              setCamera(!camera);
              last.current = { code: "", at: 0 };
            }}
          >
            <Icon name="camera" />
            {camera ? "Kameranı bağla" : "Kameranı aç"}
          </Button>
          <form
            className="flex items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!typed.trim()) return;
              await submit(typed);
              setTyped("");
              typing.current?.focus();
            }}
          >
            <Field
              label="Kodu yazın və ya skanerlə oxudun"
              ref={typing}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              className="flex-1"
            />
            <Button type="submit" tone="dark" busy={check.busy}>
              Yoxla
            </Button>
          </form>
        </section>
        <section className="space-y-5">
          <Select
            label="Oyun"
            value={matchId}
            onChange={(e) => {
              setMatchId(e.target.value);
              setOutcome(undefined);
            }}
          >
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                {versus(m)}, {kickoff(m.kickoffAt).short}
              </option>
            ))}
          </Select>
          <Field
            label="Qapı"
            placeholder="Məsələn: Qapı 3"
            maxLength={40}
            value={gate}
            onChange={(e) => rememberGate(e.target.value)}
          />
          <div>
            <SectionTitle>Son yoxlamalar</SectionTitle>
            <ErrorNotice error={log.error} onRetry={log.reload} />
            {log.data && !log.data.length && (
              <p className="border-t-2 border-ink pt-3 text-slate">Hələ bilet yoxlanmayıb.</p>
            )}
            {log.data && log.data.length > 0 && (
              <>
                <p className="mb-3">
                  Son {log.data.length} yoxlamadan {entered} giriş.
                </p>
                <ul className="border-t-2 border-ink">
                  {log.data.slice(0, 12).map((e) => (
                    <li key={e.id} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
                      <span className={`font-medium ${e.result === "accepted" ? "text-good" : "text-alert"}`}>
                        {e.result === "accepted" ? "Giriş" : SCAN_TEXT[e.result]}
                      </span>
                      <span className="shrink-0 text-sm text-slate tabular-nums">
                        {e.seat && `${e.seat.sectorId} ${e.seat.rowLabel}/${e.seat.seatLabel}, `}
                        {shortDateTime(e.scannedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
      </Wrap>
    </>
  );
}

/** Big enough to read at arm's length, and never colour alone. */
function Outcome({ outcome, busy }: { outcome?: ScanOutcome; busy: boolean }) {
  const ok = outcome?.result === "accepted";
  return (
    <div
      role="status"
      aria-live="assertive"
      className={`transition-colors duration-100 ${!outcome ? "bg-mist text-ink" : ok ? "bg-good text-white" : "bg-alert text-white"} ${busy ? "opacity-60" : ""}`}
    >
      <Wrap className="flex min-h-44 items-center gap-5 py-5">
        {!outcome ? (
          <p className="text-xl font-medium">Biletin QR kodunu kameraya göstərin.</p>
        ) : (
          <>
            <Icon name={ok ? "check" : "cross"} className="size-20 shrink-0 md:size-28" />
            <div>
              <p className="font-display text-5xl leading-tight md:text-7xl">{ok ? "Buraxın" : "Buraxmayın"}</p>
              <p className="text-lg font-medium">
                {SCAN_TEXT[outcome.result]}
                {outcome.usedAt && `: ${shortDateTime(outcome.usedAt)}`}
              </p>
              {outcome.seat && (
                <p className="text-lg">
                  Sektor {outcome.seat.sectorId}, sıra {outcome.seat.rowLabel}, yer {outcome.seat.seatLabel}
                </p>
              )}
            </div>
          </>
        )}
      </Wrap>
    </div>
  );
}

function CameraNote({ state }: { state: CameraState }) {
  const text: Partial<Record<CameraState, string>> = {
    starting: "Kamera açılır…",
    unsupported:
      "Bu brauzer kameradan QR kod oxuya bilmir. Android tətbiqindən və ya Chrome-dan istifadə edin, yaxud kodu skanerlə daxil edin.",
    denied: "Kameraya icazə verilməyib. Telefonun parametrlərində bu tətbiq üçün kameraya icazə verin.",
    missing: "Kamera tapılmadı və ya başqa tətbiq ondan istifadə edir.",
  };
  return text[state] ? <Notice tone={state === "starting" ? "info" : "error"}>{text[state]}</Notice> : null;
}
