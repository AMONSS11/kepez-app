import type { Metadata } from "next";
import { Suspense } from "react";
import { TicketsScreen } from "@/components/screens/tickets";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Biletlərim" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <TicketsScreen />
    </Suspense>
  );
}
