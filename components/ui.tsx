"use client";

import Link from "next/link";
import { useId } from "react";
import type { ApiError } from "@/lib/api/types";
import { Icon } from "./icons";

type Tone = "primary" | "dark" | "outline" | "danger";

const TONES: Record<Tone, string> = {
  primary: "bg-sun text-ink hover:bg-sun-deep",
  dark: "bg-ink text-white hover:bg-club-deep",
  outline: "border-2 border-current hover:bg-ink/5",
  danger: "bg-alert text-white hover:bg-alert/90",
};

export function buttonClass(tone: Tone = "primary", small = false) {
  const size = small ? "min-h-10 px-3.5 text-[0.9375rem]" : "min-h-12 px-6 text-[1.0625rem]";
  return `inline-flex items-center justify-center gap-2 rounded-sm font-bold leading-tight text-center transition-colors duration-150 disabled:opacity-45 ${size} ${TONES[tone]}`;
}

type ButtonProps = React.ComponentProps<"button"> & { tone?: Tone; small?: boolean; busy?: boolean };

export function Button({
  tone,
  small,
  busy,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${buttonClass(tone, small)} ${className}`}
      {...rest}
    >
      {busy ? "Gözləyin…" : children}
    </button>
  );
}

export function ButtonLink({
  tone,
  small,
  className = "",
  ...rest
}: React.ComponentProps<typeof Link> & { tone?: Tone; small?: boolean }) {
  return <Link className={`${buttonClass(tone, small)} ${className}`} {...rest} />;
}

export function TextLink({ className = "", ...rest }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={`font-bold underline decoration-2 underline-offset-4 hover:decoration-sun ${className}`}
      {...rest}
    />
  );
}

const CONTROL =
  "w-full min-h-12 rounded-sm border-2 border-line bg-white px-3 text-ink placeholder:text-slate/70 hover:border-slate focus:border-club aria-invalid:border-alert disabled:bg-mist";

type FieldShell = { label: string; hint?: string; error?: string; className?: string };

function FieldFrame({
  label,
  hint,
  error,
  className = "",
  children,
}: FieldShell & {
  children: (ids: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => React.ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "font-medium text-alert" : "text-slate"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  className,
  ...input
}: FieldShell & Omit<React.ComponentProps<"input">, "className">) {
  return (
    <FieldFrame {...{ label, hint, error, className }}>
      {(ids) => <input {...ids} {...input} className={CONTROL} />}
    </FieldFrame>
  );
}

export function TextArea({
  label,
  hint,
  error,
  className,
  rows = 4,
  ...input
}: FieldShell & Omit<React.ComponentProps<"textarea">, "className">) {
  return (
    <FieldFrame {...{ label, hint, error, className }}>
      {(ids) => <textarea {...ids} rows={rows} {...input} className={`${CONTROL} py-2.5`} />}
    </FieldFrame>
  );
}

export function Select({
  label,
  hint,
  error,
  className,
  children,
  ...input
}: FieldShell & Omit<React.ComponentProps<"select">, "className">) {
  return (
    <FieldFrame {...{ label, hint, error, className }}>
      {(ids) => (
        <select {...ids} {...input} className={`${CONTROL} text-ellipsis`}>
          {children}
        </select>
      )}
    </FieldFrame>
  );
}

const NOTICE = {
  info: "bg-mist text-ink",
  yours: "bg-sun text-ink",
  good: "bg-good text-white",
  error: "bg-alert-soft text-alert",
} as const;

export function Notice({
  tone = "info",
  children,
  className = "",
}: {
  tone?: keyof typeof NOTICE;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-sm px-4 py-3 font-medium ${NOTICE[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export function ErrorNotice({ error, onRetry }: { error?: ApiError; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <Notice tone="error" className="flex flex-wrap items-center justify-between gap-3">
      <span>{error.message}</span>
      {onRetry && (
        <Button tone="outline" small onClick={onRetry}>
          Yenidən yoxla
        </Button>
      )}
    </Notice>
  );
}

export function Loading({ label = "Yüklənir…" }: { label?: string }) {
  return (
    <p role="status" className="py-12 text-center font-medium text-slate">
      {label}
    </p>
  );
}

/** Shown when there is nothing yet, with the one thing to do about it. */
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-y border-line py-12 text-center">
      <p className="text-xl font-bold">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-prose text-slate">{children}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Wrap({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "section";
}) {
  return <Tag className={`mx-auto w-full max-w-[72rem] px-4 sm:px-6 ${className}`}>{children}</Tag>;
}

/** The blue band at the top of an inner page. */
export function PageHead({
  title,
  back,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="bg-club text-white">
      <Wrap className={`pb-7 md:pb-10 ${back ? "pt-2 md:pt-4" : "pt-5 md:pt-8"}`}>
        {back && (
          <Link
            href={back.href}
            className="-ml-1.5 mb-1 inline-flex min-h-11 items-center gap-0.5 font-medium underline-offset-4 hover:underline"
          >
            <Icon name="back" className="size-5" />
            {back.label}
          </Link>
        )}
        <h1 className="font-display text-[2.75rem] leading-[1.08] md:text-6xl">{title}</h1>
        {children && <div className="mt-2 text-lg">{children}</div>}
      </Wrap>
    </header>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="font-display text-[2rem] leading-tight md:text-4xl">{children}</h2>
      {action}
    </div>
  );
}
