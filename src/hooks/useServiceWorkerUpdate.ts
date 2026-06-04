import { useState, useEffect, useCallback } from "react";

const POLL_INTERVAL_MS = 3 * 60 * 1000;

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
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    function trackInstalling(reg: ServiceWorkerRegistration) {
      if (cancelled) return;

      if (reg.waiting) {
        setWaitingSW(reg.waiting);
        return;
      }

      const onUpdateFound = () => {
        if (cancelled) return;
        const installing = reg.installing;
        if (!installing) return;

        const onStateChange = () => {
          if (cancelled) return;
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            setWaitingSW(installing);
            installing.removeEventListener("statechange", onStateChange);
          }
        };
        installing.addEventListener("statechange", onStateChange);
      };

      reg.addEventListener("updatefound", onUpdateFound);

      return () => {
        reg.removeEventListener("updatefound", onUpdateFound);
      };
    }

    function checkForUpdate() {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (cancelled || !reg) return;
        reg.update().catch((err) => {
          console.warn("[SW] Update check failed (non-critical):", err);
        });
      });
    }

    navigator.serviceWorker.getRegistration().then((reg) => {
      if (cancelled || !reg) return;

      const cleanup = trackInstalling(reg);

      checkForUpdate();

      pollTimer = setInterval(checkForUpdate, POLL_INTERVAL_MS);

      const onVisibilityChange = () => {
        if (document.visibilityState === "visible") {
          checkForUpdate();
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);

      return () => {
        cleanup?.();
        document.removeEventListener("visibilitychange", onVisibilityChange);
      };
    });

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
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
    window.location.reload();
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
