import { useState, useEffect, useCallback } from "react";

interface ServiceWorkerUpdateState {
  updateAvailable: boolean;
  updateSW: () => Promise<void>;
  dismissUpdate: () => void;
}

export function useServiceWorkerUpdate(): ServiceWorkerUpdateState {
  const [waitingSW, setWaitingSW] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let cancelled = false;

    navigator.serviceWorker.getRegistration().then((reg) => {
      if (cancelled || !reg) return;

      if (reg.waiting) {
        setWaitingSW(reg.waiting);
      }

      reg.addEventListener("updatefound", () => {
        const newSW = reg.installing;
        if (!newSW) return;

        newSW.addEventListener("statechange", () => {
          if (cancelled) return;
          if (newSW.state === "installed" && navigator.serviceWorker.controller) {
            setWaitingSW(newSW);
          }
        });
      });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const updateSW = useCallback(async () => {
    if (!waitingSW) return;

    sessionStorage.setItem("vapolist-updated", "1");

    const swActivated = new Promise<boolean>((resolve) => {
      const onControllerChange = () => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
        resolve(true);
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

      setTimeout(() => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
        resolve(false);
      }, 10000);
    });

    waitingSW.postMessage({ type: "SKIP_WAITING" });

    const activated = await swActivated;

    if (activated) {
      window.location.reload();
    } else {
      sessionStorage.removeItem("vapolist-updated");
      window.location.reload();
    }
  }, [waitingSW]);

  const dismissUpdate = useCallback(() => {
    setWaitingSW(null);
  }, []);

  return {
    updateAvailable: waitingSW !== null,
    updateSW,
    dismissUpdate,
  };
}
