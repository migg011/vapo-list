export interface CaptureMetric {
  timestamp: number;
  event: string;
  mode: "live" | "photo";
  durationMs?: number;
  strategy?: string;
  attempts?: number;
  success: boolean;
  torch?: boolean;
  zoom?: number;
  deviceInfo?: string;
  browserInfo?: string;
  videoWidth?: number;
  videoHeight?: number;
  errorMessage?: string;
}

const metrics: CaptureMetric[] = [];
const MAX_METRICS = 200;

function getDeviceFingerprint(): string {
  const ua = navigator.userAgent;
  const w = window.screen.width;
  const h = window.screen.height;
  const dpr = window.devicePixelRatio || 1;
  return `${w}x${h}@${dpr}dpr`;
}

function getBrowserLabel(): string {
  const ua = navigator.userAgent;
  if (ua.includes("Firefox/")) return "firefox";
  if (ua.includes("Edg/")) return "edge";
  if (ua.includes("Chrome/")) return "chrome";
  if (ua.includes("Safari/") && !ua.includes("Chrome/")) return "safari";
  if (ua.includes("OPR/") || ua.includes("Opera/")) return "opera";
  return "unknown";
}

export function recordCaptureAttempt(
  event: string,
  data: Omit<CaptureMetric, "timestamp" | "deviceInfo" | "browserInfo">
): void {
  if (metrics.length >= MAX_METRICS) metrics.shift();
  metrics.push({
    ...data,
    timestamp: Date.now(),
    event,
    deviceInfo: getDeviceFingerprint(),
    browserInfo: getBrowserLabel(),
  });
}

export function getCaptureMetrics(): readonly CaptureMetric[] {
  return metrics;
}

export function getCaptureSummary() {
  const total = metrics.length;
  const successes = metrics.filter((m) => m.success);
  const failures = metrics.filter((m) => !m.success);
  const liveAttempts = metrics.filter((m) => m.mode === "live");
  const photoAttempts = metrics.filter((m) => m.mode === "photo");

  const torchActivations = metrics.filter((m) => m.event === "torch:toggle" && m.torch === true).length;
  const torchOnSuccesses = successes.filter((m) => m.torch === true);
  const torchOffSuccesses = successes.filter((m) => m.torch === false);
  const torchOnAttempts = metrics.filter((m) => m.torch === true);
  const torchOffAttempts = metrics.filter((m) => m.torch === false);

  const zoomChanges = metrics.filter((m) => m.event === "zoom:change").length;
  const zoomAttempts = metrics.filter((m) => typeof m.zoom === "number" && m.zoom > 1);
  const noZoomAttempts = metrics.filter((m) => m.zoom === 1 || (typeof m.zoom !== "number" && m.mode === "live"));
  const zoomSuccesses = successes.filter((m) => typeof m.zoom === "number" && m.zoom > 1);
  const noZoomSuccesses = successes.filter((m) => m.zoom === 1 || (typeof m.zoom !== "number" && m.mode === "live"));
  const allZoomLevels = metrics
    .filter((m) => typeof m.zoom === "number")
    .map((m) => m.zoom!);
  const avgZoom = allZoomLevels.length > 0
    ? Math.round((allZoomLevels.reduce((a, b) => a + b, 0) / allZoomLevels.length) * 10) / 10
    : 1;

  const avgDuration =
    successes.length > 0
      ? successes.reduce((sum, m) => sum + (m.durationMs ?? 0), 0) / successes.length
      : 0;

  const strategyCounts = new Map<string, number>();
  for (const m of successes) {
    if (m.strategy) {
      strategyCounts.set(m.strategy, (strategyCounts.get(m.strategy) ?? 0) + 1);
    }
  }

  const strategies = Array.from(strategyCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([strategy, count]) => ({ strategy, count, pct: Math.round((count / successes.length) * 100) }));

  return {
    total,
    successCount: successes.length,
    failureCount: failures.length,
    successRate: total > 0 ? Math.round((successes.length / total) * 100) : 0,
    liveSuccessRate:
      liveAttempts.length > 0
        ? Math.round(
            (liveAttempts.filter((m) => m.success).length / liveAttempts.length) * 100
          )
        : 0,
    photoSuccessRate:
      photoAttempts.length > 0
        ? Math.round(
            (photoAttempts.filter((m) => m.success).length / photoAttempts.length) * 100
          )
        : 0,
    avgDurationMs: Math.round(avgDuration),
    torchActivations,
    torchSuccessRate:
      torchOnAttempts.length > 0
        ? Math.round((torchOnSuccesses.length / torchOnAttempts.length) * 100)
        : 0,
    noTorchSuccessRate:
      torchOffAttempts.length > 0
        ? Math.round((torchOffSuccesses.length / torchOffAttempts.length) * 100)
        : 0,
    zoomChanges,
    avgZoomLevel: avgZoom,
    zoomSuccessRate:
      zoomAttempts.length > 0
        ? Math.round((zoomSuccesses.length / zoomAttempts.length) * 100)
        : 0,
    noZoomSuccessRate:
      noZoomAttempts.length > 0
        ? Math.round((noZoomSuccesses.length / noZoomAttempts.length) * 100)
        : 0,
    topStrategies: strategies,
    deviceBreakdown: getDeviceBreakdown(),
    browserBreakdown: getBrowserBreakdown(),
  };
}

function getDeviceBreakdown() {
  const counts = new Map<string, { total: number; success: number }>();
  for (const m of metrics) {
    const key = m.deviceInfo ?? "unknown";
    const entry = counts.get(key) ?? { total: 0, success: 0 };
    entry.total++;
    if (m.success) entry.success++;
    counts.set(key, entry);
  }
  return Array.from(counts.entries()).map(([device, data]) => ({
    device,
    ...data,
    successRate: Math.round((data.success / data.total) * 100),
  }));
}

function getBrowserBreakdown() {
  const counts = new Map<string, { total: number; success: number }>();
  for (const m of metrics) {
    const key = m.browserInfo ?? "unknown";
    const entry = counts.get(key) ?? { total: 0, success: 0 };
    entry.total++;
    if (m.success) entry.success++;
    counts.set(key, entry);
  }
  return Array.from(counts.entries()).map(([browser, data]) => ({
    browser,
    ...data,
    successRate: Math.round((data.success / data.total) * 100),
  }));
}

export function clearCaptureMetrics(): void {
  metrics.length = 0;
}
