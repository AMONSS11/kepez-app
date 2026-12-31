import type { Metadata } from "next";
import { Suspense } from "react";
import { MatchScreen } from "@/components/screens/match";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Oyun" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <MatchScreen />
    </Suspense>
  );
}
