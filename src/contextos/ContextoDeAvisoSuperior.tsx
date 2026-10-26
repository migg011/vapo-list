/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useCallback, useReducer, useRef, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import styles from "@/contextos/ContextoDeAvisoSuperior.module.css";

export type TipoDeAviso = "sucesso" | "erro" | "aviso" | "informacao";

interface AvisoSuperior {
  id: string;
  message: string;
  type: TipoDeAviso;
  leaving: boolean;
}

interface TopToastContextValue {
  showToast: (message: string, type?: TipoDeAviso, duration?: number) => string;
  dismissToast: (id?: string) => void;
}

const TopToastContext = createContext<TopToastContextValue | null>(null);

const MAX_VISIBLE = 3;
const ANIMATION_DURATION = 250;

function getDefaultDuration(type: TipoDeAviso): number {
  switch (type) {
    case "erro": return 4000;
    case "aviso": return 3500;
    default: return 2500;
  }
}

let toastCounter = 0;
function genId() {
  toastCounter = (toastCounter + 1) % Number.MAX_SAFE_INTEGER;
  return `tt-${toastCounter}-${Date.now()}`;
}

type State = AvisoSuperior[];

type Action =
  | { type: "ADD"; payload: AvisoSuperior }
  | { type: "DISMISS"; payload: string }
  | { type: "REMOVE"; payload: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "ADD": {
      const active = state.filter((t) => !t.leaving);
      if (active.length >= MAX_VISIBLE) {
        const oldestId = active[0].id;
        return [...state.filter((t) => t.id !== oldestId), action.payload];
      }
      return [...state, action.payload];
    }
    case "DISMISS":
      return state.map((t) => (t.id === action.payload ? { ...t, leaving: true } : t));
    case "REMOVE":
      return state.filter((t) => t.id !== action.payload);
  }
}

export function ProvedorDeAvisoSuperior({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, []);
  const stateRef = useRef(state);
  stateRef.current = state;

  const dismissTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const removalTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimers = useCallback((id: string) => {
    const dt = dismissTimers.current.get(id);
    if (dt) { clearTimeout(dt); dismissTimers.current.delete(id); }
    const rt = removalTimers.current.get(id);
    if (rt) { clearTimeout(rt); removalTimers.current.delete(id); }
  }, []);

  const scheduleRemoval = useCallback((id: string) => {
    const timer = setTimeout(() => {
      removalTimers.current.delete(id);
      dispatch({ type: "REMOVE", payload: id });
    }, ANIMATION_DURATION);
    removalTimers.current.set(id, timer);
  }, []);

  const scheduleDismiss = useCallback((id: string, duration: number) => {
    const timer = setTimeout(() => {
      dismissTimers.current.delete(id);
      dispatch({ type: "DISMISS", payload: id });
      scheduleRemoval(id);
    }, duration);
    dismissTimers.current.set(id, timer);
  }, [scheduleRemoval]);

  const dismissToast = useCallback((id?: string) => {
    if (id) {
      clearTimers(id);
      dispatch({ type: "DISMISS", payload: id });
      scheduleRemoval(id);
    } else {
      stateRef.current.forEach((t) => {
        clearTimers(t.id);
        dispatch({ type: "DISMISS", payload: t.id });
        scheduleRemoval(t.id);
      });
    }
  }, [clearTimers, scheduleRemoval]);

  const showToast = useCallback(
    (message: string, type: TipoDeAviso = "sucesso", duration?: number): string => {
      const current = stateRef.current;
      const existing = current.find((t) => t.message === message && t.type === type && !t.leaving);
      if (existing) {
        clearTimers(existing.id);
        scheduleDismiss(existing.id, duration ?? getDefaultDuration(type));
        return existing.id;
      }

      const id = genId();
      const dur = duration ?? getDefaultDuration(type);
      dispatch({ type: "ADD", payload: { id, message, type, leaving: false } });
      scheduleDismiss(id, dur);
      return id;
    },
    [clearTimers, scheduleDismiss],
  );

  useEffect(() => {
    const dt = dismissTimers.current;
    const rt = removalTimers.current;
    return () => {
      dt.forEach((t) => clearTimeout(t));
      rt.forEach((t) => clearTimeout(t));
    };
  }, []);

  // Value estável: novo a cada toast re-renderizaria TODA a árvore de
  // consumidores (o portal recebe o estado aqui embaixo, fora do value).
  const valorDoContexto = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <TopToastContext.Provider value={valorDoContexto}>
      <TopToastPortal toasts={state} dismissToast={dismissToast} />
      {children}
    </TopToastContext.Provider>
  );
}

function TopToastPortal({
  toasts,
  dismissToast,
}: {
  toasts: AvisoSuperior[];
  dismissToast: (id?: string) => void;
}) {
  return createPortal(
    <div className={styles.container} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`${styles.toast} ${styles[t.type]}${t.leaving ? ` ${styles.leaving}` : ""}`}
          onClick={() => dismissToast(t.id)}
        >
          {t.message}
        </div>
      ))}
    </div>,
    document.body,
  );
}

export function useAvisoSuperior(): TopToastContextValue {
  const ctx = useContext(TopToastContext);
  if (!ctx) throw new Error("useAvisoSuperior must be used within a ProvedorDeAvisoSuperior");
  return ctx;
}
