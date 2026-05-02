/**
 * useFeedback.ts
 *
 * Sistema centralizado de feedback visual para VapoList.
 * Utiliza Sonner Toast para notificações consistentes.
 *
 * Tipos de feedback:
 * - success: operações bem-sucedidas
 * - error: falhas e erros
 * - warning: avisos e alertas
 * - info: informações gerais
 * - loading: indica operação em andamento
 */

import { toast } from "sonner";
import { useCallback, useEffect, useState } from "react";

export type FeedbackType = "success" | "error" | "warning" | "info";

interface FeedbackOptions {
  duration?: number;
  description?: string;
}

const DEFAULT_DURATION = 3000;

const MESSAGES = {
  // Room Management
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
  // Items
  items: {
    added: (name: string) => `${name} adicionado`,
    updated: "Item atualizado",
    removed: (name: string) => `${name} removido`,
    merged: (name: string) => `+1 ${name}`,
    error: "Erro ao processar item",
  },
  // Categories
  category: {
    added: "Categoria criada",
    removed: "Categoria removida",
    updated: "Categoria atualizada",
    reset: "Categorias resetadas",
  },
  // Base List
  baseList: {
    saved: (count: number) => `${count} itens salvos como base`,
    loaded: "Lista base carregada",
    cleared: "Lista base limpa",
  },
  // History
  history: {
    finalized: "Mês finalizado com sucesso",
    removed: "Registro removido",
    cleared: "Histórico limpo",
  },
  // Migration
  migration: {
    started: "Migrando dados para a nuvem...",
    completed: "Dados migrados com sucesso",
    skipped: "Migração ignorada",
    error: "Erro na migração de dados",
  },
  // Connection
  connection: {
    online: "Conexão restaurada",
    offline: "Conexão perdida. Tentando reconectar...",
    syncing: "Sincronizando dados...",
    synced: "Dados sincronizados",
    syncError: "Erro na sincronização",
  },
};

function getToastOptions(type: FeedbackType, options?: FeedbackOptions) {
  return {
    duration: options?.duration ?? DEFAULT_DURATION,
    ...(options?.description && { description: options.description }),
  };
}

function getToastStyle(type: FeedbackType) {
  switch (type) {
    case "success":
      return { backgroundColor: "#10B981", color: "white" };
    case "error":
      return { backgroundColor: "#EF4444", color: "white" };
    case "warning":
      return { backgroundColor: "#F59E0B", color: "white" };
    case "info":
      return { backgroundColor: "#3B82F6", color: "white" };
    default:
      return {};
  }
}

export function useFeedback() {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      toast.success(MESSAGES.connection.online, {
        style: getToastStyle("success"),
        duration: 2000,
      });
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.error(MESSAGES.connection.offline, {
        style: getToastStyle("error"),
        duration: 4000,
      });
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    setIsOnline(navigator.onLine);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const showSuccess = useCallback((message: string, options?: FeedbackOptions) => {
    toast.success(message, {
      ...getToastOptions("success", options),
      style: getToastStyle("success"),
    });
  }, []);

  const showError = useCallback((message: string, options?: FeedbackOptions) => {
    toast.error(message, {
      ...getToastOptions("error", options),
      style: getToastStyle("error"),
    });
  }, []);

  const showWarning = useCallback((message: string, options?: FeedbackOptions) => {
    toast.warning(message, {
      ...getToastOptions("warning", options),
      style: getToastStyle("warning"),
    });
  }, []);

  const showInfo = useCallback((message: string, options?: FeedbackOptions) => {
    toast.info(message, {
      ...getToastOptions("info", options),
      style: getToastStyle("info"),
    });
  }, []);

  const showLoading = useCallback((message: string) => {
    return toast.loading(message, {
      style: { backgroundColor: "#3B82F6", color: "white" },
    });
  }, []);

  const dismissToast = useCallback((id?: string) => {
    if (id) {
      toast.dismiss(id);
    } else {
      toast.dismiss();
    }
  }, []);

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
    dismissToast,
    startSync,
    endSync,
  };
}

export { MESSAGES };