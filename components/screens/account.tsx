"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { DEMO_ACCOUNTS } from "@/lib/api/demo";
import type { Role, Session } from "@/lib/contract";
import { ROLE_NAMES } from "@/lib/roles";
import { useSession } from "@/lib/session";
import { useAction } from "@/lib/use-load";
import { Button, ButtonLink, ErrorNotice, Field, Loading, Notice, PageHead, SectionTitle, Wrap } from "../ui";
import { DeleteAccount } from "./delete-account";

/** Only addresses inside this app, so a crafted link cannot send someone elsewhere after login. */
const safeReturn = (to: string | null) => (to && /^\/(?![/\\])/.test(to) ? to : null);

export function AccountScreen() {
  const { user, ready } = useSession();
  const deleting = useSearchParams().get("sil") === "1";
  if (!ready) return <Loading />;
  return user ? <Profile deleting={deleting} /> : <SignIn deleting={deleting} />;
}

function SignIn({ deleting }: { deleting: boolean }) {
  const { api, start } = useSession();
  const router = useRouter(),
    params = useSearchParams();
  const back = deleting ? "/hesab/?sil=1" : safeReturn(params.get("qayit"));
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ email: "", password: "", fullName: "" });
  const action = useAction();
  const errors = action.error?.fields ?? {};
  const input = (name: keyof typeof form) => ({
    name,
    value: form[name],
    error: errors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: e.target.value }),
    required: true,
  });

  async function enter(work: () => Promise<Session>) {
    const session = await action.run(work);
    if (!session) return;
    start(session);
    router.replace(
      back ?? (session.user.role === "fan" ? "/biletlerim/" : session.user.role === "gate" ? "/yoxlama/" : "/idare/"),
    );
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    void enter(() =>
      mode === "login" ? api.login({ email: form.email, password: form.password }) : api.register(form),
    );
  }
  const tab = (value: typeof mode, text: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => {
        setMode(value);
        action.clear();
      }}
      className="min-h-12 flex-1 border-b-4 border-line font-bold text-slate aria-pressed:border-club aria-pressed:text-ink"
    >
      {text}
    </button>
  );

  return (
    <>
      <PageHead title={mode === "login" ? "Daxil ol" : "Qeydiyyat"} />
      <Wrap className="grid gap-x-20 gap-y-12 py-8 md:grid-cols-2 md:py-12">
        <section className="max-w-md">
          {back?.startsWith("/yerler") && (
            <Notice tone="yours" className="mb-6">
              Seçdiyiniz yerlər yadda saxlanıldı. Davam etmək üçün daxil olun.
            </Notice>
          )}
          {deleting && <Notice className="mb-6">Hesabı silmək üçün əvvəlcə daxil olun.</Notice>}
          {params.get("silindi") === "1" && (
            <Notice tone="good" className="mb-6">
              Hesabınız silindi.
            </Notice>
          )}
          <div className="mb-6 flex">
            {tab("login", "Hesabım var")}
            {tab("register", "Yeni hesab")}
          </div>
          <form onSubmit={submit} className="space-y-5" noValidate>
            {mode === "register" && <Field label="Ad və soyad" autoComplete="name" {...input("fullName")} />}
            <Field label="E-poçt" type="email" inputMode="email" autoComplete="email" {...input("email")} />
            <Field
              label="Parol"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              hint={mode === "register" ? "Ən azı 8 simvol." : undefined}
              {...input("password")}
            />
            {action.error && !Object.keys(errors).length && <ErrorNotice error={action.error} />}
            <Button type="submit" busy={action.busy} className="w-full">
              {mode === "login" ? "Daxil ol" : "Hesab yarat"}
            </Button>
          </form>
        </section>
        {api.mode === "demo" && (
          <section>
            <SectionTitle>Demo hesablar</SectionTitle>
            <p className="mb-4 max-w-prose">Tətbiqi hər rolun gözü ilə yoxlayın. Parol lazım deyil.</p>
            <ul className="border-t-2 border-ink">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.role} className="border-b border-line">
                  <button
                    type="button"
                    onClick={() => enter(() => api.login({ email: a.email, password: "demo" }))}
                    className="flex min-h-14 w-full items-center justify-between gap-4 text-left hover:bg-mist"
                  >
                    <span className="font-bold">{ROLE_NAMES[a.role]}</span>
                    <span className="text-[0.9375rem] text-slate">{DEMO_HINTS[a.role]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Wrap>
    </>
  );
}

const DEMO_HINTS: Record<Role, string> = {
  fan: "bilet alır",
  gate: "qapıda bilet yoxlayır",
  cashier: "ödəniş qəbul edir",
  manager: "oyunları və qiymətləri idarə edir",
  admin: "hər şeyi idarə edir",
};

function Profile({ deleting }: { deleting: boolean }) {
  const { api, user, setUser, end, can } = useSession();
  const router = useRouter();
  const [name, setName] = useState(user!.fullName);
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });
  const [saved, setSaved] = useState<"name" | "password">();
  const rename = useAction(),
    repass = useAction();
  const staff = can("bookings.read", "matches.manage");

  return (
    <>
      <PageHead title={user!.fullName}>
        <p>
          {user!.email}
          {user!.role !== "fan" && `, ${ROLE_NAMES[user!.role].toLowerCase()}`}
        </p>
      </PageHead>
      <Wrap className="grid gap-x-20 gap-y-12 py-8 md:grid-cols-2 md:py-12">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/biletlerim/">Biletlərim</ButtonLink>
            {can("gate.scan") && (
              <ButtonLink href="/yoxlama/" tone="dark">
                Bilet yoxlaması
              </ButtonLink>
            )}
            {staff && (
              <ButtonLink href="/idare/" tone="dark">
                İdarə paneli
              </ButtonLink>
            )}
          </div>
          <Button
            tone="outline"
            onClick={async () => {
              await end();
              router.replace("/");
            }}
          >
            Hesabdan çıx
          </Button>
        </div>
        <div className="max-w-md space-y-12">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const u = await rename.run(() => api.updateProfile(name));
              if (u) {
                setUser(u);
                setName(u.fullName);
                setSaved("name");
              }
            }}
          >
            <Field
              label="Ad və soyad"
              value={name}
              autoComplete="name"
              onChange={(e) => {
                setName(e.target.value);
                setSaved(undefined);
              }}
              error={rename.error?.fields.fullName}
            />
            {rename.error && !rename.error.fields.fullName && <ErrorNotice error={rename.error} />}
            <Button type="submit" tone="dark" busy={rename.busy} disabled={name === user!.fullName}>
              Adı yadda saxla
            </Button>
            {saved === "name" && <Notice tone="good">Ad yadda saxlanıldı.</Notice>}
          </form>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await repass.run(async () => {
                await api.changePassword(passwords);
                return true;
              });
              if (ok) {
                setPasswords({ currentPassword: "", newPassword: "" });
                setSaved("password");
              }
            }}
          >
            <Field
              label="Hazırkı parol"
              type="password"
              autoComplete="current-password"
              value={passwords.currentPassword}
              error={repass.error?.fields.currentPassword}
              onChange={(e) => {
                setPasswords({ ...passwords, currentPassword: e.target.value });
                setSaved(undefined);
              }}
            />
            <Field
              label="Yeni parol"
              type="password"
              autoComplete="new-password"
              hint="Ən azı 8 simvol. Digər cihazlarda hesabdan çıxış ediləcək."
              value={passwords.newPassword}
              error={repass.error?.fields.newPassword}
              onChange={(e) => {
                setPasswords({ ...passwords, newPassword: e.target.value });
                setSaved(undefined);
              }}
            />
            {repass.error && !Object.keys(repass.error.fields).length && <ErrorNotice error={repass.error} />}
            <Button
              type="submit"
              tone="dark"
              busy={repass.busy}
              disabled={!passwords.currentPassword || !passwords.newPassword}
            >
              Parolu dəyiş
            </Button>
            {saved === "password" && <Notice tone="good">Parol dəyişdirildi.</Notice>}
          </form>
          <div className="border-t-2 border-line pt-8">
            <DeleteAccount open={deleting} />
          </div>
        </div>
      </Wrap>
    </>
  );
}
