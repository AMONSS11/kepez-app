import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountScreen } from "@/components/screens/account";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Hesab" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <AccountScreen />
    </Suspense>
  );
}
