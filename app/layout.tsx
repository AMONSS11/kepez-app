import Link from "next/link";
import "./globals.css";
export const metadata = { title: "Kəpəz FK | Bilet satışı" };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="az"><body className="bg-[#071d4a] text-white">{children}<Link href="/3d/" style={{position:"fixed",right:16,bottom:16,zIndex:10,background:"#ffd200",color:"#071d4a",padding:"12px 18px",borderRadius:24,fontWeight:700}}>3D DEMO</Link></body></html>;
}
