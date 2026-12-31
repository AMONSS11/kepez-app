import type { Metadata, Viewport } from "next";
import { AppProviders } from "@/components/providers";
import { Shell } from "@/components/shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kəpəz FK | Bilet satışı", template: "%s | Kəpəz FK" },
  description: "Kəpəz FK-nın oyunları, xəbərləri və Gəncə stadionuna biletlər.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b46b5",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="az">
      <body>
        <AppProviders>
          <Shell>{children}</Shell>
        </AppProviders>
      </body>
    </html>
  );
}
