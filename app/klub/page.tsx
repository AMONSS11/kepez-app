import type { Metadata } from "next";
import { ClubScreen } from "@/components/screens/club";

export const metadata: Metadata = { title: "Klub" };

export default function Page() {
  return <ClubScreen />;
}
