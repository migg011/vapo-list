import { useState, useCallback } from "react";
import { useAtualizacaoDoServiceWorker } from "@/ganchos/ui/useAtualizacaoDoServiceWorker";
import { useAvisoDeAtualizacao } from "@/ganchos/ui/useAvisoDeAtualizacao";
import { UpdateOverlay } from "./UpdateOverlay";
import { UpdateSuccessToast } from "./UpdateSuccessToast";

export function UpdateManager() {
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
        <UpdateOverlay
          onConfirm={handleConfirm}
          onDismiss={dismissUpdate}
          updating={updating}
        />
      )}
      <UpdateSuccessToast show={showToast} onDone={dismissToast} />
    </>
  );
}
