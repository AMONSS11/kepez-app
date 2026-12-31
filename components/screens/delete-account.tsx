"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isOver } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useBookings } from "@/lib/use-bookings";
import { useAction } from "@/lib/use-load";
import { Button, ErrorNotice, Field, Notice, SectionTitle, TextLink } from "../ui";

/** `open` shows the form straight away, for the deletion link on the app's Google Play page. */
export function DeleteAccount({ open }: { open: boolean }) {
  const { user } = useSession();
  const [asking, setAsking] = useState(open);
  if (user?.role !== "fan") return <p className="text-slate">Əməkdaş hesabını silmək üçün adminə müraciət edin.</p>;
  if (asking) return <DeleteForm onKeep={() => setAsking(false)} />;
  return (
    <Button tone="outline" onClick={() => setAsking(true)}>
      Hesabı sil
    </Button>
  );
}

function DeleteForm({ onKeep }: { onKeep(): void }) {
  const { api, end } = useSession();
  const router = useRouter();
  const { data } = useBookings();
  const [password, setPassword] = useState("");
  const action = useAction();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "start" });
  }, []);

  const upcoming = (data?.bookings ?? []).filter((b) => !isOver(b.match)).flatMap((b) => b.tickets);
  const tickets = upcoming.filter((t) => t.status === "valid").length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const deleted = await action.run(async () => {
      await api.deleteAccount(password);
      return true;
    });
    if (!deleted) return;
    await end();
    router.replace("/hesab/?silindi=1");
  }

  return (
    <form ref={form} tabIndex={-1} onSubmit={submit} className="scroll-mt-6 space-y-4" noValidate>
      <SectionTitle>Hesabı sil</SectionTitle>
      <p>
        Adınız, e-poçtunuz və parolunuz həmişəlik silinəcək, ödənilməmiş sifarişləriniz ləğv olunacaq. Bunu geri
        qaytarmaq olmur.
      </p>
      {tickets > 0 && (
        <Notice tone="yours">
          {tickets} biletiniz qapıda etibarlı qalacaq, amma {tickets === 1 ? "onu" : "onları"} tətbiqdə daha aça
          bilməyəcəksiniz. Əvvəlcə{" "}
          <TextLink href="/biletlerim/">QR {tickets === 1 ? "kodun" : "kodların"} şəklini saxlayın</TextLink>.
        </Notice>
      )}
      <Field
        label="Parol"
        type="password"
        autoComplete="current-password"
        hint={api.mode === "demo" ? "Demo rejimində istənilən parol keçir." : undefined}
        value={password}
        error={action.error?.fields.password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {action.error && !action.error.fields.password && <ErrorNotice error={action.error} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" tone="danger" busy={action.busy} disabled={!password}>
          Hesabı həmişəlik sil
        </Button>
        <Button tone="outline" onClick={onKeep}>
          Saxla
        </Button>
      </div>
    </form>
  );
}
