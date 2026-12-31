"use client";

import { SelectionProvider } from "@/lib/selection";
import { SessionProvider } from "@/lib/session";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <SelectionProvider>{children}</SelectionProvider>
    </SessionProvider>
  );
}
