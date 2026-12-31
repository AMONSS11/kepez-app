import type { Metadata } from "next";
import { Suspense } from "react";
import { NewsItemScreen } from "@/components/screens/news";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Xəbər" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <NewsItemScreen />
    </Suspense>
  );
}
