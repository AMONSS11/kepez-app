"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { ButtonLink, Empty, PageHead, Wrap } from "./ui";

export function SignInFirst({ title }: { title: string }) {
  const path = usePathname(),
    query = useSearchParams().toString();
  const here = `${path.endsWith("/") ? path : `${path}/`}${query ? `?${query}` : ""}`;
  return (
    <>
      <PageHead title={title} />
      <Wrap className="py-10">
        <Empty
          title="Əvvəlcə hesabınıza daxil olun"
          action={<ButtonLink href={`/hesab/?qayit=${encodeURIComponent(here)}`}>Daxil ol</ButtonLink>}
        >
          Biletləriniz hesabınızda saxlanılır və istənilən telefonda açılır.
        </Empty>
      </Wrap>
    </>
  );
}
