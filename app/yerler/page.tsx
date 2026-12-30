import type { Metadata } from "next";
import { Suspense } from "react";
import { SeatsScreen } from "@/components/screens/seats";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Yer seçimi" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <SeatsScreen />
    </Suspense>
  );
}
