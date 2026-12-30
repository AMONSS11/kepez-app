"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { dateOnly } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { ButtonLink, Empty, ErrorNotice, Loading, PageHead, Wrap } from "../ui";

export function NewsScreen() {
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.news(), [api]);
  return (
    <>
      <PageHead title="Xəbərlər" />
      <Wrap className="py-8 md:py-12">
        <ErrorNotice error={error} onRetry={reload} />
        {loading && <Loading />}
        {data && !data.length && <Empty title="Hələ xəbər yoxdur" />}
        {data && data.length > 0 && (
          <ul className="border-t-2 border-ink">
            {data.map((n) => (
              <li key={n.id} className="grid gap-x-10 border-b border-line py-6 md:grid-cols-[11rem_1fr]">
                <p className="mb-1 text-slate">{n.publishedAt && dateOnly(n.publishedAt)}</p>
                <div>
                  <h2 className="text-2xl font-bold leading-tight md:text-3xl">
                    <Link
                      href={`/xeber/?ad=${n.slug}`}
                      className="decoration-sun decoration-4 underline-offset-4 hover:underline"
                    >
                      {n.title}
                    </Link>
                  </h2>
                  <p className="mt-2 max-w-prose text-lg">{n.summary}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Wrap>
    </>
  );
}

export function NewsItemScreen() {
  const slug = useSearchParams().get("ad") ?? "";
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.newsItem(slug), [api, slug]);
  if (!data) {
    return (
      <Wrap className="py-10">
        {loading ? (
          <Loading />
        ) : error?.code === "not_found" ? (
          <Empty title="Bu xəbər tapılmadı" action={<ButtonLink href="/xeberler/">Xəbərlərə bax</ButtonLink>} />
        ) : (
          <ErrorNotice error={error} onRetry={reload} />
        )}
      </Wrap>
    );
  }
  return (
    <article>
      <PageHead title={data.title} back={{ href: "/xeberler/", label: "Xəbərlər" }}>
        {data.publishedAt && <p>{dateOnly(data.publishedAt)}</p>}
      </PageHead>
      <Wrap className="py-8 md:py-12">
        <div className="max-w-[65ch] space-y-5 text-lg leading-relaxed">
          {data.summary && <p className="text-xl font-medium">{data.summary}</p>}
          {data.body
            .split(/\n{2,}/)
            .filter(Boolean)
            .map((p, i) => (
              <p key={i} className="whitespace-pre-line">
                {p}
              </p>
            ))}
        </div>
      </Wrap>
    </article>
  );
}
