const DEBUG = typeof process !== "undefined"
  ? process.env?.NODE_ENV === "development"
  : false;

export interface NfceDiagnostic {
  event: string;
  timestamp: number;
  duration?: number;
  details?: Record<string, unknown>;
}

const diagnostics: NfceDiagnostic[] = [];
const MAX_DIAGNOSTICS = 50;

export function logNfceEvent(
  event: string,
  details?: Record<string, unknown>,
  duration?: number
): void {
  const entry: NfceDiagnostic = {
    event,
    timestamp: Date.now(),
    duration,
    details,
  };
  diagnostics.push(entry);
  if (diagnostics.length > MAX_DIAGNOSTICS) {
    diagnostics.shift();
  }
  if (DEBUG) {
    const msg = `[NFCe] ${event}${duration ? ` (${duration}ms)` : ""}`;
    if (details) {
      console.debug(msg, details);
    } else {
      console.debug(msg);
    }
  }
}

export function logNfceParserResult(
  itemCount: number,
  strategy: "sefaz-am" | "columnar" | "none",
  htmlLength: number
): void {
  logNfceEvent("parser:complete", {
    itemCount,
    strategy,
    htmlLength,
  });
}

export function logNfceLookupTiming(
  url: string,
  durationMs: number,
  status: "success" | "error" | "timeout"
): void {
  logNfceEvent("lookup:complete", {
    host: (() => { try { return new URL(url).hostname; } catch { return "unknown"; } })(),
    durationMs,
    status,
  }, durationMs);
}

export function logNfceValidationError(error: string): void {
  logNfceEvent("validation:rejected", { error });
}

export function logNfceImportResult(
  itemCount: number,
  successCount: number,
  errorCount: number
): void {
  logNfceEvent("import:complete", {
    itemCount,
    successCount,
    errorCount,
  });
}

export function getNfceDiagnostics(): readonly NfceDiagnostic[] {
  return diagnostics;
}

export function clearNfceDiagnostics(): void {
  diagnostics.length = 0;
}
