"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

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

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      login: (username: string, password: string) => {
        const normalizedUsername = username.trim();
        if (
          normalizedUsername === VALID_USERNAME &&
          password === VALID_PASSWORD
        ) {
          setUser({ username: normalizedUsername });
          return true;
        }
        return false;
      },
      logout: () => {
        setUser(null);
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
