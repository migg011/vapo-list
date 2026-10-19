export type EstadoDoDisjuntor = "CLOSED" | "OPEN" | "HALF_OPEN";

interface CircuitBreakerConfig {
  failureThreshold: number;
  openTimeoutMs: number;
}

interface CircuitBreakerState {
  state: EstadoDoDisjuntor;
  consecutiveFailures: number;
  lastFailureTime: number;
  openedAt: number;
}

const DEFAULT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 3,
  openTimeoutMs: 900_000,
};

let state: CircuitBreakerState = {
  state: "CLOSED",
  consecutiveFailures: 0,
  lastFailureTime: 0,
  openedAt: 0,
};

let config: CircuitBreakerConfig = { ...DEFAULT_CONFIG };

export function configurarDisjuntor(overrides: Partial<CircuitBreakerConfig>): void {
  config = { ...config, ...overrides };
}

export function obterEstadoDoDisjuntor(): EstadoDoDisjuntor {
  if (state.state === "OPEN") {
    const elapsed = Date.now() - state.openedAt;
    if (elapsed >= config.openTimeoutMs) {
      state.state = "HALF_OPEN";
    }
  }
  return state.state;
}

export function disjuntorEstaAberto(): boolean {
  return obterEstadoDoDisjuntor() === "OPEN";
}

export function registrarSucessoDoDisjuntor(): void {
  state.consecutiveFailures = 0;
  state.state = "CLOSED";
  state.openedAt = 0;
}

export function registrarFalhaDoDisjuntor(isQuotaError: boolean): "OPEN" | "CLOSED" {
  state.consecutiveFailures++;
  state.lastFailureTime = Date.now();

  if (isQuotaError && state.consecutiveFailures >= config.failureThreshold) {
    state.state = "OPEN";
    state.openedAt = Date.now();
    return "OPEN";
  }

  if (!isQuotaError) {
    state.consecutiveFailures = 0;
  }

  return state.state === "OPEN" ? "OPEN" : "CLOSED";
}

export function reiniciarDisjuntor(): void {
  state = {
    state: "CLOSED",
    consecutiveFailures: 0,
    lastFailureTime: 0,
    openedAt: 0,
  };
}

export function obterEstatisticasDoDisjuntor(): {
  state: EstadoDoDisjuntor;
  consecutiveFailures: number;
  lastFailureTime: number;
  openedAt: number;
} {
  return {
    state: obterEstadoDoDisjuntor(),
    consecutiveFailures: state.consecutiveFailures,
    lastFailureTime: state.lastFailureTime,
    openedAt: state.openedAt,
  };
}
