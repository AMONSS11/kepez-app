import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminScreen } from "@/components/admin/admin";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "İdarə paneli" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <AdminScreen />
    </Suspense>
  );
}
