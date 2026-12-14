"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  api,
  clearSession,
  getAccessToken,
  getStoredUser,
  login as apiLogin,
  type Role,
  type SessionUser
} from "./api";

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<SessionUser>;
  signOut: () => Promise<void>;
  can: (...roles: Role[]) => boolean;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      if (!getAccessToken()) {
        setLoading(false);
        return;
      }
      try {
        const me = await api<SessionUser>("/auth/me");
        if (active) setUser(me);
      } catch {
        if (active) {
          clearSession();
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    hydrate();
    const onSession = () => setUser(getStoredUser());
    window.addEventListener("supplysphere:session", onSession);
    return () => {
      active = false;
      window.removeEventListener("supplysphere:session", onSession);
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const next = await apiLogin(email, password);
    setUser(next);
    return next;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      /* local session is cleared regardless */
    }
    clearSession();
    setUser(null);
  }, []);

  const can = useCallback(
    (...roles: Role[]) => {
      if (!user) return false;
      return user.role === "admin" || roles.includes(user.role);
    },
    [user]
  );

  const refreshUser = useCallback(async () => {
    const me = await api<SessionUser>("/auth/me");
    setUser(me);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("supplysphere.user", JSON.stringify(me));
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, signIn, signOut, can, refreshUser }),
    [user, loading, signIn, signOut, can, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="flex flex-col items-center gap-4">
          <span className="h-10 w-10 animate-spin rounded-full border-2 border-black/10 border-t-black" />
          <p className="text-sm text-black/50">Opening your workspace…</p>
        </div>
      </div>
    );
  }
  if (!user) return null;
  return <>{children}</>;
}
