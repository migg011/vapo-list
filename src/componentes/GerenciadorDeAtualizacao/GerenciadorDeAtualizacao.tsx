import { useState, useCallback } from "react";
import { useAtualizacaoDoServiceWorker } from "@/ganchos/ui/useAtualizacaoDoServiceWorker";
import { useAvisoDeAtualizacao } from "@/ganchos/ui/useAvisoDeAtualizacao";
import { SobreposicaoDeAtualizacao } from "@/componentes/SobreposicaoDeAtualizacao/SobreposicaoDeAtualizacao";
import { AvisoDeAtualizacaoConcluida } from "@/componentes/AvisoDeAtualizacaoConcluida/AvisoDeAtualizacaoConcluida";

export function GerenciadorDeAtualizacao() {
  const { updateAvailable, updateSW, dismissUpdate } = useAtualizacaoDoServiceWorker();
  const { showToast, dismissToast } = useAvisoDeAtualizacao();
  const [updating, setUpdating] = useState(false);

  const handleConfirm = useCallback(async () => {
    setUpdating(true);
    try {
      await updateSW();
    } catch {
      window.location.reload();
    }
  }, [updateSW]);

  return (
    <>
      {updateAvailable && (
        <SobreposicaoDeAtualizacao
          onConfirm={handleConfirm}
          onDismiss={dismissUpdate}
          updating={updating}
        />
      )}
      <AvisoDeAtualizacaoConcluida show={showToast} onDone={dismissToast} />
    </>
  );
}
