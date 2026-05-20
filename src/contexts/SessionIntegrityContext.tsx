/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useCallback, useRef, useState } from "react";

export type SessionEndReason = "owner_deleted" | "not_found";

interface SessionState {
  status: "active" | "ending" | "ended";
  reason: SessionEndReason | null;
}

interface SessionIntegrityValue {
  session: SessionState;
  sessionKey: number;
  endSession: (reason: SessionEndReason) => void;
  resetSession: () => void;
  clearSessionData: () => void;
}

const SessionIntegrityContext = createContext<SessionIntegrityValue | null>(null);

export function SessionIntegrityProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "active", reason: null });
  const [sessionKey, setSessionKey] = useState(0);
  const cancelledRef = useRef<{ current: boolean } | null>(null);

  const clearSessionData = useCallback(() => {
    localStorage.removeItem("sharedListId");
  }, []);

  const endSession = useCallback((reason: SessionEndReason) => {
    clearSessionData();
    const cancelled = { current: false };
    cancelledRef.current = cancelled;
    setSession({ status: "ending", reason });
    requestAnimationFrame(() => {
      if (cancelled.current) return;
      setSession({ status: "ended", reason });
    });
  }, [clearSessionData]);

  const resetSession = useCallback(() => {
    if (cancelledRef.current) cancelledRef.current.current = true;
    clearSessionData();
    setSessionKey((k) => k + 1);
    setSession({ status: "active", reason: null });
  }, [clearSessionData]);

  return (
    <SessionIntegrityContext.Provider value={{ session, sessionKey, endSession, resetSession, clearSessionData }}>
      {children}
    </SessionIntegrityContext.Provider>
  );
}

export function useSessionIntegrity(): SessionIntegrityValue {
  const ctx = useContext(SessionIntegrityContext);
  if (!ctx) throw new Error("useSessionIntegrity must be used within SessionIntegrityProvider");
  return ctx;
}
