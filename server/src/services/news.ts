import type { NewsInput, NewsItem, NewsStatus } from "../../../lib/contract.ts";
import { isPgError, PG, type Db, type Queryable } from "../db.ts";
import { notFound } from "../errors.ts";
import { audit } from "./audit.ts";

type NewsRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  status: NewsStatus;
  published_at: Date | null;
};

const toNews = (r: NewsRow): NewsItem => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  summary: r.summary,
  body: r.body,
  status: r.status,
  publishedAt: r.published_at?.toISOString() ?? null,
});

const LATIN: Record<string, string> = { ə: "e", ğ: "g", ı: "i", i̇: "i", ö: "o", ş: "s", ç: "c", ü: "u" };

export function slugify(title: string): string {
  const plain = title
    .replaceAll("İ", "i")
    .replaceAll("I", "ı")
    .toLowerCase()
    .replace(/[əğıöşçü]/g, (c) => LATIN[c]!);
  return (
    plain
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
      .replace(/-+$/, "") || "xeber"
  );
}

const IS_PUBLIC = "status = 'published' AND published_at <= now()";

export async function listNews(q: Queryable, { withDrafts = false } = {}): Promise<NewsItem[]> {
  const { rows } = await q.query<NewsRow>(
    `SELECT * FROM news ${withDrafts ? "" : `WHERE ${IS_PUBLIC}`} ORDER BY coalesce(published_at, updated_at) DESC LIMIT 100`,
  );
  return rows.map(toNews);
}

export async function getNews(q: Queryable, slug: string): Promise<NewsItem> {
  const { rows } = await q.query<NewsRow>(`SELECT * FROM news WHERE slug = $1 AND ${IS_PUBLIC}`, [slug]);
  if (!rows[0]) throw notFound();
  return toNews(rows[0]);
}

export async function createNews(db: Db, actorId: string, n: NewsInput): Promise<NewsItem> {
  const base = slugify(n.title);
  for (let i = 1; ; i++) {
    try {
      return await db.tx(async (q) => {
        const { rows } = await q.query<NewsRow>(
          `INSERT INTO news (slug, title, summary, body, status, published_at, author_id)
           VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'published' THEN now() END, $6) RETURNING *`,
          [i === 1 ? base : `${base}-${i}`, n.title, n.summary, n.body, n.status, actorId],
        );
        await audit(q, actorId, "create", "news", rows[0]!.id, { title: n.title, status: n.status });
        return toNews(rows[0]!);
      });
    } catch (e) {
      if (!isPgError(e, PG.uniqueViolation, "news_slug_key") || i >= 50) throw e;
    }
  }
}

/** The address stays the same when the title changes, so shared links keep working. */
export async function updateNews(db: Db, actorId: string, id: string, n: NewsInput): Promise<NewsItem> {
  return db.tx(async (q) => {
    const { rows } = await q.query<NewsRow>(
      `UPDATE news SET title = $2, summary = $3, body = $4, status = $5, updated_at = now(),
         published_at = CASE WHEN $5 = 'published' THEN coalesce(published_at, now()) ELSE published_at END
       WHERE id = $1 RETURNING *`,
      [id, n.title, n.summary, n.body, n.status],
    );
    if (!rows[0]) throw notFound();
    await audit(q, actorId, "update", "news", id, { title: n.title, status: n.status });
    return toNews(rows[0]);
  });
}
