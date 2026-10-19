import { gerarFingerprintComoTexto } from "./fingerprint";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { removerAcentos } from "./utilitariosDeTexto";

export interface ComparacaoEmSombra {
  rawName: string;
  oldNormalization: string;
  newCanonicalName: string;
  oldFingerprint: string;
  newFingerprint: string;
  diverges: boolean;
}

const shadowLog: ComparacaoEmSombra[] = [];
const MAX_SHADOW_LOG = 200;

export function compararEmSombra(rawName: string, oldResult: string): ComparacaoEmSombra | null {
  if (!funcionalidadeEstaAtiva("ENABLE_SHADOW_LOGGING")) return null;

  const newFp = gerarFingerprintComoTexto(rawName);
  const oldFp = removerAcentos(oldResult.toLowerCase())
    .replace(/[^a-z0-9]/g, "");

  const comparison: ComparacaoEmSombra = {
    rawName,
    oldNormalization: oldResult,
    newCanonicalName: oldResult,
    oldFingerprint: oldFp,
    newFingerprint: newFp,
    diverges: oldFp !== newFp.replace(/^v\d+__/, ""),
  };

  shadowLog.push(comparison);
  if (shadowLog.length > MAX_SHADOW_LOG) {
    shadowLog.shift();
  }

  return comparison;
}

export function obterRegistroEmSombra(): readonly ComparacaoEmSombra[] {
  return shadowLog;
}

export function obterTaxaDeDivergencia(): number {
  if (shadowLog.length === 0) return 0;
  const divergent = shadowLog.filter((c) => c.diverges).length;
  return divergent / shadowLog.length;
}

export function limparRegistroEmSombra(): void {
  shadowLog.length = 0;
}
