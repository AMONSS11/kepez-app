import type { ApiErrorBody } from "../contract.ts";
import { ApiError, type Api, type TokenSource } from "./types.ts";

type FetchLike = (url: string, init: RequestInit) => Promise<Response> | Response;
const TIMEOUT = 15_000;

type Options = {
  fetch?: FetchLike;
  /** Called when the server no longer accepts the saved login. */ onExpired?: () => void;
};

export function createHttpApi(
  baseUrl: string,
  token: TokenSource,
  { fetch: fetchImpl = (u, i) => fetch(u, i), onExpired }: Options = {},
): Api {
  const base = baseUrl.replace(/\/+$/, "");

  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {};
    const t = token();
    if (t) headers.Authorization = `Bearer ${t}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await fetchImpl(`${base}/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new ApiError("network", "Serverlə əlaqə yoxdur. İnterneti yoxlayıb yenidən cəhd edin.");
    }
    if (res.ok) return res;
    const problem = (await res.json().catch(() => null)) as ApiErrorBody | null;
    if (!problem?.error) throw new ApiError("internal", "Server cavab vermədi. Bir az sonra yenidən yoxlayın.");
    if (problem.error.code === "unauthenticated" && t) onExpired?.();
    throw new ApiError(problem.error.code, problem.error.message, problem.error);
  }
  const json = async <T>(method: string, path: string, body?: unknown) =>
    (await (await send(method, path, body)).json()) as T;
  const get = <T>(path: string) => json<T>("GET", path);
  const post = <T>(path: string, body?: unknown) => json<T>("POST", path, body);
  const id = encodeURIComponent;
  const query = (values: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(values)) if (v) q.set(k, v);
    return q.size ? `?${q}` : "";
  };

  return {
    mode: "live",
    settings: () => get("/settings"),
    matches: () => get("/matches"),
    match: (m) => get(`/matches/${id(m)}`),
    seatMap: (m, s) => get(`/matches/${id(m)}/sectors/${id(s)}`),
    news: () => get("/news"),
    newsItem: (slug) => get(`/news/${id(slug)}`),

    register: (input) => post("/auth/register", input),
    login: (input) => post("/auth/login", input),
    logout: async () => {
      await send("POST", "/auth/logout");
    },
    me: () => get("/me"),
    updateProfile: (fullName) => json("PATCH", "/me", { fullName }),
    changePassword: async (input) => {
      await send("POST", "/auth/password", input);
    },
    deleteAccount: async (password) => {
      await send("DELETE", "/me", { password });
    },

    hold: (matchId, seatIds) => post("/bookings", { matchId, seatIds }),
    bookings: () => get("/bookings"),
    booking: (b) => get(`/bookings/${id(b)}`),
    confirm: (b) => post(`/bookings/${id(b)}/confirm`),
    cancel: (b) => post(`/bookings/${id(b)}/cancel`),

    scan: (input) => post("/gate/scan", input),
    scanLog: (matchId) => get(`/gate/log${query({ matchId })}`),

    admin: {
      matches: () => get("/admin/matches"),
      match: (m) => get(`/admin/matches/${id(m)}`),
      seatMap: (m, s) => get(`/admin/matches/${id(m)}/sectors/${id(s)}`),
      saveMatch: (m, input) => (m ? json("PUT", `/admin/matches/${id(m)}`, input) : post("/admin/matches", input)),
      setOffer: (m, s, offer) => json("PUT", `/admin/matches/${id(m)}/sectors/${id(s)}`, offer),
      setBlocks: (m, seatIds, blocked) => json("PUT", `/admin/matches/${id(m)}/blocks`, { seatIds, blocked }),
      report: (m) => get(`/admin/matches/${id(m)}/report`),
      bookingsCsv: async (m) => {
        const text = await (await send("GET", `/admin/matches/${id(m)}/bookings.csv`)).text();
        // text() drops the UTF-8 mark, and without it Excel shows ə and ş as junk.
        return text.startsWith("\uFEFF") ? text : `\uFEFF${text}`;
      },
      sectors: () => get("/admin/sectors"),
      setPlan: (s, rows) => json("PUT", `/admin/sectors/${id(s)}/plan`, { rows }),
      bookings: (f) => get(`/admin/bookings${query({ matchId: f.matchId, status: f.status, q: f.q })}`),
      pay: (b) => post(`/admin/bookings/${id(b)}/pay`),
      cancel: (b) => post(`/admin/bookings/${id(b)}/cancel`),
      news: () => get("/admin/news"),
      saveNews: (n, input) => (n ? json("PUT", `/admin/news/${id(n)}`, input) : post("/admin/news", input)),
      users: (q) => get(`/admin/users${query({ q })}`),
      updateUser: (u, change) => json("PATCH", `/admin/users/${id(u)}`, change),
      audit: () => get("/admin/audit"),
    },
  };
}
