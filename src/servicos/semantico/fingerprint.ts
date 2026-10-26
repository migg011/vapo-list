import type { FingerprintSemantico } from "./tipos";
import { normalizarNomeDeProdutoSincrono } from "./normalizador";

const FINGERPRINT_VERSION = "v1";
const EMPTY_PLACEHOLDER = "x";

export function gerarFingerprint(rawName: string): FingerprintSemantico {
  if (!rawName || typeof rawName !== "string") {
    return { versao: FINGERPRINT_VERSION, marca: "", produto: "", variante: "", volume: "", bruto: rawName ?? "" };
  }

  const normalized = normalizarNomeDeProdutoSincrono(rawName);

  return {
    versao: FINGERPRINT_VERSION,
    marca: normalized.marca.toLowerCase().trim(),
    produto: normalized.produto.toLowerCase().trim(),
    variante: normalized.variante.toLowerCase().trim(),
    volume: normalized.volume.toLowerCase().trim(),
    bruto: rawName,
  };
}

export function converterFingerprintParaTexto(fp: FingerprintSemantico): string {
  return [
    fp.versao,
    fp.marca || EMPTY_PLACEHOLDER,
    fp.produto || EMPTY_PLACEHOLDER,
    fp.variante || EMPTY_PLACEHOLDER,
    fp.volume || EMPTY_PLACEHOLDER,
  ].join("__");
}

// Função pura em caminho quente: o parse chama o mesmo rawName 2× (situacao
// semântica + candidatos) e a NFC-e repete por item. Cache limitado com
// despejo FIFO — nenhuma observável além da CPU.
const TAMANHO_MAXIMO_DO_CACHE_DE_FINGERPRINT = 2000;
const cacheDeFingerprint = new Map<string, string>();

export function gerarFingerprintComoTexto(rawName: string): string {
  const noCache = cacheDeFingerprint.get(rawName);
  if (noCache !== undefined) return noCache;

  const texto = converterFingerprintParaTexto(gerarFingerprint(rawName));

  if (cacheDeFingerprint.size >= TAMANHO_MAXIMO_DO_CACHE_DE_FINGERPRINT) {
    const chaveMaisAntiga = cacheDeFingerprint.keys().next().value;
    if (chaveMaisAntiga !== undefined) {
      cacheDeFingerprint.delete(chaveMaisAntiga);
    }
  }
  cacheDeFingerprint.set(rawName, texto);
  return texto;
}
