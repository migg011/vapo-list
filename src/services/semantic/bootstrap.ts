import { isFeatureEnabled } from "./featureFlags";
import { hydrateTopEntries } from "./repository";
import { upsertEntry } from "./dictionary";
import { recordSemanticMetric } from "./metrics";
import { getTopFingerprints } from "./metrics";
import { lookupFirestore } from "./repository";
import { generateFingerprintString } from "./fingerprint";
import { initializeGeminiClient, startGeminiScheduler } from "./enrichment";

let bootstrapped = false;

export async function bootstrapSemanticRuntime(): Promise<void> {
  if (bootstrapped) return;
  bootstrapped = true;

  const startTime = Date.now();

  if (isFeatureEnabled("ENABLE_HYDRATION_ON_BOOT") && isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) {
    try {
      const entries = await hydrateTopEntries(100);
      for (const entry of entries) {
        upsertEntry(entry);
      }
      recordSemanticMetric("bootstrap:hydrate", { count: entries.length, durationMs: Date.now() - startTime });
    } catch (err) {
      recordSemanticMetric("bootstrap:hydrate:error", { error: String(err) });
    }

    if (isFeatureEnabled("ENABLE_RUNTIME_METRICS")) {
      try {
        const topFps = getTopFingerprints(20);
        let warmed = 0;
        for (const fp of topFps) {
          const l2 = await lookupFirestore(fp.fingerprint);
          if (l2) {
            upsertEntry(l2);
            warmed++;
          }
        }
        recordSemanticMetric("bootstrap:warmup", { count: warmed, durationMs: Date.now() - startTime });
      } catch {
        recordSemanticMetric("bootstrap:warmup:error");
      }
    }
  }

  if (isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT")) {
    const initialized = initializeGeminiClient();
    if (initialized) {
      startGeminiScheduler();
      recordSemanticMetric("bootstrap:gemini:started", { durationMs: Date.now() - startTime });
    } else {
      recordSemanticMetric("bootstrap:gemini:init_error", { durationMs: Date.now() - startTime });
    }
  }

  recordSemanticMetric("bootstrap:complete", {
    durationMs: Date.now() - startTime,
    flags: isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE"),
  });
}

export function resetBootstrap(): void {
  bootstrapped = false;
}
