export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

interface CircuitBreakerConfig {
  failureThreshold: number;
  openTimeoutMs: number;
}

interface CircuitBreakerState {
  state: CircuitState;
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

export function configureCircuitBreaker(overrides: Partial<CircuitBreakerConfig>): void {
  config = { ...config, ...overrides };
}

export function getCircuitState(): CircuitState {
  if (state.state === "OPEN") {
    const elapsed = Date.now() - state.openedAt;
    if (elapsed >= config.openTimeoutMs) {
      state.state = "HALF_OPEN";
    }
  }
  return state.state;
}

export function isCircuitOpen(): boolean {
  return getCircuitState() === "OPEN";
}

export function recordCircuitSuccess(): void {
  state.consecutiveFailures = 0;
  state.state = "CLOSED";
  state.openedAt = 0;
}

export function recordCircuitFailure(isQuotaError: boolean): "OPEN" | "CLOSED" {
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

export function resetCircuitBreaker(): void {
  state = {
    state: "CLOSED",
    consecutiveFailures: 0,
    lastFailureTime: 0,
    openedAt: 0,
  };
}

export function getCircuitBreakerStats(): {
  state: CircuitState;
  consecutiveFailures: number;
  lastFailureTime: number;
  openedAt: number;
} {
  return {
    state: getCircuitState(),
    consecutiveFailures: state.consecutiveFailures,
    lastFailureTime: state.lastFailureTime,
    openedAt: state.openedAt,
  };
}
