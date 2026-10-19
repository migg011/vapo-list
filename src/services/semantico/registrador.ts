function isDebugMode(): boolean {
  try {
    return (
      typeof import.meta !== "undefined" &&
      import.meta.env &&
      (import.meta.env as Record<string, string | undefined>).VITE_DEBUG_MODE === "true"
    );
  } catch {
    return false;
  }
}

export const registradorSemantico = {
  log: (...args: unknown[]) => {
    if (isDebugMode()) {
      console.log(...args);
    }
  },
  warn: (...args: unknown[]) => {
    if (isDebugMode()) {
      console.warn(...args);
    }
  },
  error: (...args: unknown[]) => {
    console.error(...args);
  },
};
