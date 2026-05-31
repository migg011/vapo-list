import { useState, useCallback } from "react";
import { useServiceWorkerUpdate } from "@/hooks/useServiceWorkerUpdate";
import { usePostUpdateToast } from "@/hooks/usePostUpdateToast";
import { UpdateOverlay } from "./UpdateOverlay";
import { UpdateSuccessToast } from "./UpdateSuccessToast";

export function UpdateManager() {
  const { updateAvailable, updateSW, dismissUpdate } = useServiceWorkerUpdate();
  const { showToast, dismissToast } = usePostUpdateToast();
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
