/**
 * useNFCeDuplicateInterceptor
 *
 * Hook que intercepta tentativas de reimportação de notas fiscais.
 * Fornece reações reativas quando uma chave de acesso duplicada é detectada,
 * oferecendo opções claras de cancelamento, reprocessamento ou atualização
 * dos metadados da importação sem duplicar registros no banco.
 */

import { useCallback, useState } from "react";
import type { NFCeData } from "@/services/nfce/types";
import type { NFCeDuplicateStatus, NFCeDuplicateAction } from "@/services/nfce/registryTypes";
import { isDuplicateAccessKey } from "@/services/nfce/registry";

export interface DuplicateInterceptorState {
  /** Status atual da detecção de duplicata. */
  duplicateStatus: NFCeDuplicateStatus | null;
  /** Ação selecionada pelo usuário (null = aguardando decisão). */
  selectedAction: NFCeDuplicateAction | null;
  /** Se o interceptor está em processo de resolve. */
  isResolving: boolean;
}

export interface DuplicateInterceptorActions {
  /**
   * Verifica se os dados escaneados correspondem a uma NFC-e duplicada.
   * Deve ser chamado APÓS a validação bem-sucedida do QR Code.
   */
  checkDuplicate: (roomId: string, data: NFCeData) => void;

  /**
   * Registra a ação escolhida pelo usuário para a duplicata.
   */
  resolveAction: (action: NFCeDuplicateAction) => void;

  /**
   * Limpa o estado do interceptor (após resolver ou cancelar).
   */
  reset: () => void;
}

export interface DuplicateInterceptorReturn {
  state: DuplicateInterceptorState;
  actions: DuplicateInterceptorActions;
}

const INITIAL_STATE: DuplicateInterceptorState = {
  duplicateStatus: null,
  selectedAction: null,
  isResolving: false,
};

export function useNFCeDuplicateInterceptor(): DuplicateInterceptorReturn {
  const [state, setState] = useState<DuplicateInterceptorState>(INITIAL_STATE);

  const checkDuplicate = useCallback(
    (roomId: string, data: NFCeData) => {
      if (!roomId || !data?.accessKey) {
        setState((prev) => ({
          ...prev,
          duplicateStatus: { isDuplicate: false },
        }));
        return;
      }

      const status = isDuplicateAccessKey(roomId, data.accessKey);
      setState((prev) => ({
        ...prev,
        duplicateStatus: status,
        selectedAction: null,
        isResolving: false,
      }));
    },
    [],
  );

  const resolveAction = useCallback((action: NFCeDuplicateAction) => {
    setState((prev) => ({
      ...prev,
      selectedAction: action,
      isResolving: true,
    }));
  }, []);

  const reset = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  return {
    state,
    actions: {
      checkDuplicate,
      resolveAction,
      reset,
    },
  };
}
