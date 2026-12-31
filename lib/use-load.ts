"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api/types.ts";

export type Loaded<T> = {
  data: T | undefined;
  error: ApiError | undefined;
  loading: boolean;
  reload(): Promise<void>;
  set(data: T): void;
};

export const asApiError = (e: unknown) =>
  e instanceof ApiError ? e : new ApiError("internal", "Gözlənilməz xəta baş verdi. Səhifəni yeniləyin.");

/** Fetches when the page opens and whenever `deps` change. `reload` refreshes without hiding what is on screen. */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]): Loaded<T> {
  const [state, setState] = useState<{ data?: T; error?: ApiError; loading: boolean }>({ loading: true });
  const turn = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what the request depends on
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await load();
      if (mine === turn.current) setState({ data, loading: false });
    } catch (e) {
      if (mine === turn.current) setState((s) => ({ data: s.data, error: asApiError(e), loading: false }));
    }
  }, deps);

  useEffect(() => {
    setState({ loading: true });
    void reload();
    return () => {
      turn.current++;
    };
  }, [reload]);

  const set = useCallback((data: T) => {
    turn.current++;
    setState({ data, loading: false });
  }, []);
  return { data: state.data, error: state.error, loading: state.loading, reload, set };
}

/** Runs one action at a time and keeps its error, for forms and buttons. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const run = useCallback(async <T>(work: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(undefined);
    try {
      return await work();
    } catch (e) {
      setError(asApiError(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, clear: useCallback(() => setError(undefined), []) };
}
