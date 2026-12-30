import type { Metadata } from "next";
import { Suspense } from "react";
import { TicketScreen } from "@/components/screens/ticket";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Bilet" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <TicketScreen />
    </Suspense>
  );
}
