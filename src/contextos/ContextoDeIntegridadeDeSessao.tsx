/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useCallback, useRef, useState, useMemo } from "react";
import { armazenamento } from "@/utilitarios/armazenamento";

export type MotivoDeFimDeSessao = "owner_deleted" | "not_found";

interface SessionState {
  status: "active" | "ending" | "ended";
  reason: MotivoDeFimDeSessao | null;
}

interface SessionIntegrityValue {
  session: SessionState;
  sessionKey: number;
  endSession: (reason: MotivoDeFimDeSessao) => void;
  /**
   * Reabre a sessão. Com `proximaSalaId`, o app remonta já na sala indicada
   * (fim de sessão com outra sala disponível); o id já vem validado do índice.
   */
  resetSession: (proximaSalaId?: string) => void;
  clearSessionData: () => void;
}

const SessionIntegrityContext = createContext<SessionIntegrityValue | null>(null);

export function ProvedorDeIntegridadeDeSessao({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "active", reason: null });
  const [sessionKey, setSessionKey] = useState(0);
  const cancelledRef = useRef<{ current: boolean } | null>(null);

  const clearSessionData = useCallback(() => {
    armazenamento.removerTexto("sharedListId");
  }, []);

  const endSession = useCallback((reason: MotivoDeFimDeSessao) => {
    clearSessionData();
    const cancelled = { current: false };
    cancelledRef.current = cancelled;
    setSession({ status: "ending", reason });
    requestAnimationFrame(() => {
      if (cancelled.current) return;
      setSession({ status: "ended", reason });
    });
  }, [clearSessionData]);

  const resetSession = useCallback((proximaSalaId?: string) => {
    if (cancelledRef.current) cancelledRef.current.current = true;
    clearSessionData();
    if (proximaSalaId) armazenamento.gravarTexto("sharedListId", proximaSalaId);
    setSessionKey((k) => k + 1);
    setSession({ status: "active", reason: null });
  }, [clearSessionData]);

  // Value estável: os 4 callbacks são referências fixas — sem o memo, o
  // objeto novo derrubava a memoização de TODOS os consumidores a cada render.
  const valorDoContexto = useMemo(
    () => ({ session, sessionKey, endSession, resetSession, clearSessionData }),
    [session, sessionKey, endSession, resetSession, clearSessionData],
  );

  return (
    <SessionIntegrityContext.Provider value={valorDoContexto}>
      {children}
    </SessionIntegrityContext.Provider>
  );
}

export function useIntegridadeDeSessao(): SessionIntegrityValue {
  const ctx = useContext(SessionIntegrityContext);
  if (!ctx) throw new Error("useIntegridadeDeSessao must be used within ProvedorDeIntegridadeDeSessao");
  return ctx;
}
