import type { Metadata } from "next";
import { MatchesScreen } from "@/components/screens/matches";

export const metadata: Metadata = { title: "Oyunlar" };

export default function Page() {
  return <MatchesScreen />;
}
