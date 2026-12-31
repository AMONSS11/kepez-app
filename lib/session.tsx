"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createDemoApi, resetDemo, type SimpleStorage } from "./api/demo.ts";
import { createHttpApi } from "./api/http.ts";
import type { Api } from "./api/types.ts";
import type { Permission, Session, User } from "./contract.ts";

const SESSION_KEY = "kepez.session";
const TICKETS_KEY = "kepez.tickets";

/** Browser storage that quietly does nothing where it is blocked, as in some previews and private windows. */
export const deviceStorage: SimpleStorage = {
  getItem: (k) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => window.localStorage.setItem(k, v),
  removeItem: (k) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* nothing stored */
    }
  },
};
const store = (key: string, value: unknown) => {
  try {
    deviceStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* blocked or full */
  }
};
function readStored<T>(key: string): T | null {
  try {
    return JSON.parse(deviceStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

type SessionValue = {
  api: Api;
  user: User | null;
  /** False until the saved login has been read, so pages do not flash the logged-out view. */
  ready: boolean;
  start(session: Session): void;
  end(): Promise<void>;
  setUser(user: User): void;
  can(...permissions: Permission[]): boolean;
  restartDemo(): void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const token = useRef<string | null>(null);
  const [user, setUserState] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const forget = useCallback(() => {
    token.current = null;
    deviceStorage.removeItem(SESSION_KEY);
    deviceStorage.removeItem(TICKETS_KEY);
    setUserState(null);
  }, []);

  const api = useMemo<Api>(() => {
    const server = process.env.NEXT_PUBLIC_API_URL;
    const current = () => token.current;
    return server
      ? createHttpApi(server, current, { onExpired: forget })
      : createDemoApi({ storage: deviceStorage, token: current, onExpired: forget });
  }, [forget]);

  const setUser = useCallback((next: User) => {
    setUserState(next);
    store(SESSION_KEY, { token: token.current, user: next });
  }, []);

  useEffect(() => {
    const saved = readStored<{ token: string; user: User }>(SESSION_KEY);
    if (saved?.token) {
      token.current = saved.token;
      setUserState(saved.user);
      // With no signal the saved login stays, so tickets can still be opened at the gate.
      api.me().then(setUser, () => {});
    }
    setReady(true);
  }, [api, setUser]);

  const value = useMemo<SessionValue>(
    () => ({
      api,
      user,
      ready,
      setUser,
      start(session) {
        token.current = session.token;
        setUser(session.user);
      },
      async end() {
        await api.logout().catch(() => {});
        forget();
      },
      can: (...permissions) => permissions.some((p) => user?.permissions.includes(p)),
      restartDemo() {
        resetDemo(deviceStorage);
        forget();
        window.location.reload();
      },
    }),
    [api, user, ready, setUser, forget],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession needs SessionProvider");
  return value;
}

/** The last tickets this phone saw, for when there is no signal at the stadium. */
export const savedTickets = {
  read: <T,>(userId: string) => {
    const saved = readStored<{ userId: string; at: string; bookings: T }>(TICKETS_KEY);
    return saved?.userId === userId ? saved : null;
  },
  write: (userId: string, bookings: unknown) => store(TICKETS_KEY, { userId, at: new Date().toISOString(), bookings }),
};
