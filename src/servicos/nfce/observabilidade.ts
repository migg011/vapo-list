const DEBUG = typeof process !== "undefined"
  ? process.env?.NODE_ENV === "development"
  : false;

export interface DiagnosticoDaNfce {
  event: string;
  timestamp: number;
  duration?: number;
  details?: Record<string, unknown>;
}

const diagnostics: DiagnosticoDaNfce[] = [];
const MAX_DIAGNOSTICS = 50;

export function registrarEventoDaNfce(
  event: string,
  details?: Record<string, unknown>,
  duration?: number
): void {
  const entry: DiagnosticoDaNfce = {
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

export function registrarResultadoDaAnaliseDaNfce(
  itemCount: number,
  strategy: "sefaz-am" | "columnar" | "none",
  htmlLength: number
): void {
  registrarEventoDaNfce("analise:completa", {
    itemCount,
    strategy,
    htmlLength,
  });
}

export function registrarTempoDaConsultaDaNfce(
  url: string,
  durationMs: number,
  status: "success" | "error" | "timeout"
): void {
  registrarEventoDaNfce("consulta:completa", {
    host: (() => { try { return new URL(url).hostname; } catch { return "unknown"; } })(),
    durationMs,
    status,
  }, durationMs);
}

export function registrarErroDeValidacaoDaNfce(error: string): void {
  registrarEventoDaNfce("validacao:rejeitada", { error });
}

export function registrarResultadoDeImportacaoDaNfce(
  itemCount: number,
  successCount: number,
  errorCount: number
): void {
  registrarEventoDaNfce("importacao:completa", {
    itemCount,
    successCount,
    errorCount,
  });
}

export function obterDiagnosticosDaNfce(): readonly DiagnosticoDaNfce[] {
  return diagnostics;
}

export function limparDiagnosticosDaNfce(): void {
  diagnostics.length = 0;
}
