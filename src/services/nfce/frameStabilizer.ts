import { QR_MULTI_ATTEMPT_COUNT, QR_MULTI_ATTEMPT_DELAY_MS } from "./constants";

export interface StabilizationResult {
  result: string;
  attempt: number;
  totalAttempts: number;
}

export async function stabilizeAndDecode(
  canvas: HTMLCanvasElement,
  decodeFn: (dataUrl: string) => Promise<string | null>,
  maxAttempts: number = QR_MULTI_ATTEMPT_COUNT,
  delayMs: number = QR_MULTI_ATTEMPT_DELAY_MS
): Promise<StabilizationResult | null> {
  const dataUrl = canvas.toDataURL("image/png");

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const result = await decodeFn(dataUrl);
    if (result) {
      return { result, attempt, totalAttempts: attempt };
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  return null;
}

export async function stabilizeAndDecodeVideo(
  video: HTMLVideoElement,
  decodeFn: (dataUrl: string) => Promise<string | null>,
  maxAttempts: number = QR_MULTI_ATTEMPT_COUNT,
  delayMs: number = QR_MULTI_ATTEMPT_DELAY_MS
): Promise<StabilizationResult | null> {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d")!;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/png");

    const result = await decodeFn(dataUrl);
    if (result) {
      return { result, attempt, totalAttempts: attempt };
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  return null;
}
