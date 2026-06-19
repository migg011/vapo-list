function hasGeminiApiKey(): boolean {
  if (typeof import.meta !== "undefined") {
    const key = (import.meta.env as Record<string, string | undefined>)?.VITE_GEMINI_API_KEY;
    if (key?.trim()) return true;
  }
  try {
    if (typeof process !== "undefined" && process.env?.GEMINI_API_KEY) return true;
  } catch {
    // process.env may be unavailable in browser runtime — silently fall through
  }
  return false;
}

const AUTO_GEMINI = hasGeminiApiKey();

const FLAGS: Record<string, boolean> = {
  ENABLE_SEMANTIC_PIPELINE: true,
  ENABLE_SHADOW_LOGGING: true,
  ENABLE_FIRESTORE_DICTIONARY: AUTO_GEMINI,
  ENABLE_HYDRATION_ON_BOOT: false,
  ENABLE_ENRICHMENT_QUEUE: true,
  ENABLE_REVISION_HISTORY: true,
  ENABLE_RUNTIME_METRICS: true,
  ENABLE_CONFIDENCE_ESCALATION: true,
  ENABLE_GEMINI_ENRICHMENT: AUTO_GEMINI,
  ENABLE_GEMINI_BATCHING: true,
  ENABLE_GEMINI_STRUCTURED_OUTPUTS: true,
  ENABLE_GEMINI_CIRCUIT_BREAKER: true,
  ENABLE_GEMINI_CACHE: true,
  ENABLE_GEMINI_METRICS: true,
};

export function isFeatureEnabled(flag: string): boolean {
  return FLAGS[flag] ?? false;
}

export function setFeatureFlag(flag: string, enabled: boolean): void {
  FLAGS[flag] = enabled;
}

export function getAllFlags(): Readonly<Record<string, boolean>> {
  return { ...FLAGS };
}

export function resetFlags(): void {
  const autoGemini = hasGeminiApiKey();
  FLAGS.ENABLE_SEMANTIC_PIPELINE = true;
  FLAGS.ENABLE_SHADOW_LOGGING = true;
  FLAGS.ENABLE_FIRESTORE_DICTIONARY = autoGemini;
  FLAGS.ENABLE_HYDRATION_ON_BOOT = false;
  FLAGS.ENABLE_ENRICHMENT_QUEUE = true;
  FLAGS.ENABLE_REVISION_HISTORY = true;
  FLAGS.ENABLE_RUNTIME_METRICS = true;
  FLAGS.ENABLE_CONFIDENCE_ESCALATION = true;
  FLAGS.ENABLE_GEMINI_ENRICHMENT = autoGemini;
  FLAGS.ENABLE_GEMINI_BATCHING = true;
  FLAGS.ENABLE_GEMINI_STRUCTURED_OUTPUTS = true;
  FLAGS.ENABLE_GEMINI_CIRCUIT_BREAKER = true;
  FLAGS.ENABLE_GEMINI_CACHE = true;
  FLAGS.ENABLE_GEMINI_METRICS = true;
}
