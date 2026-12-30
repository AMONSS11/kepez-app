import type { Metadata } from "next";
import { NewsScreen } from "@/components/screens/news";

export const metadata: Metadata = { title: "Xəbərlər" };

export default function Page() {
  return <NewsScreen />;
}
