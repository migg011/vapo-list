const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 60_000;
const MAX_RETRIES = 3;

export function calcularAtrasoExponencial(attempt: number): number {
  const exponential = BASE_DELAY_MS * Math.pow(2, attempt);
  const jitter = Math.random() * 0.5 * exponential;
  const delay = exponential + jitter;
  return Math.min(delay, MAX_DELAY_MS);
}

export function obterMaximoDeRetentativas(): number {
  return MAX_RETRIES;
}
