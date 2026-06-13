"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type SessionUser = {
  username: string;
};

type SessionContextValue = {
  user: SessionUser | null;
  login: (username: string, password: string) => boolean;
  logout: () => void;
};

const SessionContext = createContext<SessionContextValue | undefined>(undefined);

const VALID_USERNAME = "user";
const VALID_PASSWORD = "password";
const SESSION_STORAGE_KEY = "pm_user";

function loadStoredUser(): SessionUser | null {
  if (typeof window === "undefined") {
    return null;
  }

  const username = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!username) {
    return null;
  }
  return { username };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    const storedUser = loadStoredUser();
    if (storedUser) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUser(storedUser);
    }
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      login: (username: string, password: string) => {
        const normalizedUsername = username.trim();
        if (
          normalizedUsername === VALID_USERNAME &&
          password === VALID_PASSWORD
        ) {
          const sessionUser = { username: normalizedUsername };
          setUser(sessionUser);
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem(SESSION_STORAGE_KEY, normalizedUsername);
          }
          return true;
        }
        return false;
      },
      logout: () => {
        setUser(null);
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
        }
      },
    }),
    [user],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within SessionProvider");
  }
  return context;
}
