import { useState, useEffect, useCallback } from "react";

const STORAGE_KEY = "vapolist-updated";

export function useAvisoDeAtualizacao() {
  const [showToast, setShowToast] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(STORAGE_KEY)) {
      sessionStorage.removeItem(STORAGE_KEY);
      setShowToast(true);
    }
  }, []);

  const dismissToast = useCallback(() => {
    setShowToast(false);
  }, []);

  return { showToast, dismissToast };
}
