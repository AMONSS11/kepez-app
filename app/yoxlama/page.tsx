import type { Metadata } from "next";
import { Suspense } from "react";
import { GateScreen } from "@/components/screens/gate";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Bilet yoxlaması" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <GateScreen />
    </Suspense>
  );
}
