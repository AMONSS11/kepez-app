"use client";

import { useState } from "react";
import { Button } from "./ui";

/** Asks once more, in place, before something that cannot be taken back. */
export function ConfirmButton({
  children,
  question,
  yes,
  busy,
  onConfirm,
}: {
  children: React.ReactNode;
  question: string;
  yes: string;
  busy?: boolean;
  onConfirm(): Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button tone="outline" small onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  return (
    <span role="group" aria-label={question} className="inline-flex flex-wrap items-center justify-end gap-2">
      <span className="text-sm font-medium">{question}</span>
      <Button
        tone="danger"
        small
        busy={busy}
        autoFocus
        onClick={async () => {
          await onConfirm();
          setAsking(false);
        }}
      >
        {yes}
      </Button>
      <Button tone="outline" small onClick={() => setAsking(false)}>
        Saxla
      </Button>
    </span>
  );
}
