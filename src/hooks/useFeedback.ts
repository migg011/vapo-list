import { useCallback, useEffect, useState } from "react";
import { useTopToast, type ToastType } from "@/contexts/TopToastContext";

export type FeedbackType = ToastType;

interface FeedbackOptions {
  duration?: number;
  description?: string;
}

const DEFAULT_DURATION = 3000;

const MESSAGES = {
  room: {
    created: "Sala criada com sucesso!",
    joined: "Conectado à sala compartilhada",
    left: "Saiu da sala",
    joinError: "Não foi possível entrar na sala",
    notFound: "Sala não encontrada",
    timeout: "Conexão lenta. Tente novamente.",
    networkError: "Erro de conexão. Verifique sua internet.",
    invalidCode: "Código de sala inválido",
  },
  items: {
    added: (name: string) => `${name} adicionado`,
    updated: "Item atualizado",
    removed: (name: string) => `${name} removido`,
    merged: (name: string) => `+1 ${name}`,
    error: "Erro ao processar item",
  },
  category: {
    added: "Categoria criada",
    removed: "Categoria removida",
    updated: "Categoria atualizada",
    reset: "Categorias resetadas",
  },
  baseList: {
    saved: (count: number) => `${count} itens salvos como base`,
    loaded: "Lista base carregada",
    cleared: "Lista base limpa",
  },
  history: {
    finalized: "Mês finalizado com sucesso",
    removed: "Registro removido",
    cleared: "Histórico limpo",
  },
  migration: {
    started: "Migrando dados para a nuvem...",
    completed: "Dados migrados com sucesso",
    skipped: "Migração ignorada",
    error: "Erro na migração de dados",
  },
  connection: {
    online: "Conexão restaurada",
    offline: "Conexão perdida. Tentando reconectar...",
    syncing: "Sincronizando dados...",
    synced: "Dados sincronizados",
    syncError: "Erro na sincronização",
  },
};

export function useFeedback() {
  const { showToast, dismissToast } = useTopToast();
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast(MESSAGES.connection.online, "success", 2000);
    };

    const handleOffline = () => {
      setIsOnline(false);
      showToast(MESSAGES.connection.offline, "error", 4000);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    setIsOnline(navigator.onLine);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [showToast]);

  const showSuccess = useCallback(
    (message: string, options?: FeedbackOptions) => {
      showToast(message, "success", options?.duration);
    },
    [showToast],
  );

  const showError = useCallback(
    (message: string, options?: FeedbackOptions) => {
      showToast(message, "error", options?.duration);
    },
    [showToast],
  );

  const showWarning = useCallback(
    (message: string, options?: FeedbackOptions) => {
      showToast(message, "warning", options?.duration);
    },
    [showToast],
  );

  const showInfo = useCallback(
    (message: string, options?: FeedbackOptions) => {
      showToast(message, "info", options?.duration);
    },
    [showToast],
  );

  const showLoading = useCallback(
    (message: string) => {
      return showToast(message, "info", 9999999);
    },
    [showToast],
  );

  const dismissCurrentToast = useCallback(
    (id?: string) => {
      dismissToast(id);
    },
    [dismissToast],
  );

  const startSync = useCallback(() => {
    setIsSyncing(true);
    showInfo(MESSAGES.connection.syncing);
  }, [showInfo]);

  const endSync = useCallback(() => {
    setIsSyncing(false);
  }, []);

  return {
    isOnline,
    isSyncing,
    messages: MESSAGES,
    showSuccess,
    showError,
    showWarning,
    showInfo,
    showLoading,
    dismissToast: dismissCurrentToast,
    startSync,
    endSync,
  };
}

export { MESSAGES };
