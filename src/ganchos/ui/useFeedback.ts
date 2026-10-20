import { useCallback, useEffect, useState } from "react";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";

interface OpcoesDeFeedback {
  duration?: number;
  description?: string;
}


const AVISO_DE_CONEXAO_PERDIDA = "Conexão perdida. Tentando reconectar...";
const AVISO_DE_CONEXAO_RESTAURADA = "Conexão restaurada";

export function useFeedback() {
  const { showToast } = useAvisoSuperior();
  const [estaOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast(AVISO_DE_CONEXAO_RESTAURADA, "sucesso", 2000);
    };

    const handleOffline = () => {
      setIsOnline(false);
      showToast(AVISO_DE_CONEXAO_PERDIDA, "erro", 4000);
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
    (message: string, options?: OpcoesDeFeedback) => {
      showToast(message, "sucesso", options?.duration);
    },
    [showToast],
  );

  const showError = useCallback(
    (message: string, options?: OpcoesDeFeedback) => {
      showToast(message, "erro", options?.duration);
    },
    [showToast],
  );


  const showInfo = useCallback(
    (message: string, options?: OpcoesDeFeedback) => {
      showToast(message, "informacao", options?.duration);
    },
    [showToast],
  );





  return {
    estaOnline,
    showSuccess,
    showError,
    showInfo,
  };
}
