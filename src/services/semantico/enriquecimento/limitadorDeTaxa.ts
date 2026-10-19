const MAX_RPM = 10;
const WINDOW_MS = 60_000;
const MIN_INTERVAL_MS = WINDOW_MS / MAX_RPM;
const TOKEN_ESTIMATE_RATIO = 2.5;
const DEFAULT_TPM_THRESHOLD = 10_000;

const requestTimestamps: number[] = [];
let tpmThreshold = DEFAULT_TPM_THRESHOLD;

export function configurarLimitadorDeTaxa(threshold: number): void {
  tpmThreshold = threshold;
}

export function rpmEstaDisponivel(): boolean {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  while (requestTimestamps.length > 0 && requestTimestamps[0] <= cutoff) {
    requestTimestamps.shift();
  }
  return requestTimestamps.length < MAX_RPM;
}

export function obterRpmUsado(): number {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  while (requestTimestamps.length > 0 && requestTimestamps[0] <= cutoff) {
    requestTimestamps.shift();
  }
  return requestTimestamps.length;
}

export function obterRpmRestante(): number {
  return MAX_RPM - obterRpmUsado();
}

export function registrarRequisicaoDeRpm(): void {
  requestTimestamps.push(Date.now());
}

export function estimarTpmParaItens(items: Array<{ rawName: string }>): number {
  const totalChars = items.reduce((sum, item) => sum + item.rawName.length, 0);
  return Math.ceil(totalChars / TOKEN_ESTIMATE_RATIO);
}

export function tpmEstaDentroDoLimite(items: Array<{ rawName: string }>): boolean {
  return estimarTpmParaItens(items) <= tpmThreshold;
}

export function dividirLotePorTpm(
  items: Array<{ fingerprint: string; rawName: string }>,
  maxBatchSize: number
): Array<Array<{ fingerprint: string; rawName: string }>> {
  const lotes: Array<Array<{ fingerprint: string; rawName: string }>> = [];
  let current: Array<{ fingerprint: string; rawName: string }> = [];
  let currentTpm = 0;

  for (const item of items) {
    const itemTpm = estimarTpmParaItens([item]);
    const willExceedTpm = currentTpm + itemTpm > tpmThreshold;
    const willExceedSize = current.length >= maxBatchSize;

    if ((willExceedTpm || willExceedSize) && current.length > 0) {
      lotes.push(current);
      current = [];
      currentTpm = 0;
    }
    current.push(item);
    currentTpm += itemTpm;
  }

  if (current.length > 0) {
    lotes.push(current);
  }

  return lotes;
}

export function obterIntervaloMinimoMs(): number {
  return MIN_INTERVAL_MS;
}

export function reiniciarLimitadorDeTaxa(): void {
  requestTimestamps.length = 0;
}
