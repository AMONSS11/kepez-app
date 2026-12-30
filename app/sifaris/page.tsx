import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderScreen } from "@/components/screens/order";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Sifariş" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <OrderScreen />
    </Suspense>
  );
}
