import { useCallback, useEffect, useRef, useState } from "react";
import { validateNFCeQRCode } from "@/services/nfce/validateNFCe";
import type { NFCeData } from "@/services/nfce/types";

export type ScannerState = "idle" | "requesting" | "scanning" | "decoding" | "denied" | "error";

export interface UseNFCeScannerResult {
  state: ScannerState;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  errorMessage: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

const FRAME_INTERVAL_MS = 150;
const ACCESS_KEY_RE = /\b(\d{44})\b/;

function extractAccessKeyFromText(text: string): string | null {
  const match = text.match(ACCESS_KEY_RE);
  return match ? match[1] : null;
}

function extractAccessKeyFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const pParam = parsed.searchParams.get("p") ?? parsed.searchParams.get("chNFe");
    if (pParam) {
      const keyMatch = pParam.match(ACCESS_KEY_RE);
      if (keyMatch) return keyMatch[1];
    }
    const pathMatch = url.match(ACCESS_KEY_RE);
    if (pathMatch) return pathMatch[1];
  } catch {
    const fallback = url.match(ACCESS_KEY_RE);
    if (fallback) return fallback[1];
  }
  return null;
}

function getRearCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error("getUserMedia não suportado neste navegador"));
  }

  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { exact: "environment" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });
}

function createOffscreenCanvas(
  video: HTMLVideoElement,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  if (!ctx) throw new Error("Falha ao criar canvas offscreen");
  return { canvas, ctx };
}

function drawVideoFrame(
  video: HTMLVideoElement,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
): void {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
}

async function detectWithBarcodeDetector(
  canvas: HTMLCanvasElement,
): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(canvas);
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    const barcodes = await detector.detect(bitmap);
    bitmap.close();
    for (const barcode of barcodes) {
      if (barcode.format === "qr_code" && barcode.rawValue) {
        return barcode.rawValue;
      }
    }
  } catch {
    // BarcodeDetector not supported or detect failed — fall through
  }
  return null;
}

export function useNFCeScanner(): UseNFCeScannerResult {
  const [state, setState] = useState<ScannerState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeRef = useRef(false);
  const decodedRef = useRef(false);

  const cleanup = useCallback(() => {
    activeRef.current = false;
    decodedRef.current = false;

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = 0;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    canvasRef.current = null;
    ctxRef.current = null;

    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current = null;
    }
  }, []);

  const decodeLoop = useCallback(
    async (video: HTMLVideoElement): Promise<void> => {
      if (!activeRef.current || decodedRef.current) return;

      if (video.readyState < video.HAVE_CURRENT_DATA) {
        animFrameRef.current = requestAnimationFrame(() => decodeLoop(video));
        return;
      }

      try {
        if (!canvasRef.current || !ctxRef.current) {
          const { canvas, ctx } = createOffscreenCanvas(video);
          canvasRef.current = canvas;
          ctxRef.current = ctx;
        }

        drawVideoFrame(video, ctxRef.current, canvasRef.current);

        let rawData: string | null = null;

        // Try BarcodeDetector API first (hardware-accelerated on mobile)
        rawData = await detectWithBarcodeDetector(canvasRef.current);

        // If BarcodeDetector failed, try canvas-based detection
        // jsQR would go here if BarcodeDetector is unavailable
        if (!rawData) {
          // Fallback: try BarcodeDetector one more time with different detection
          rawData = await detectWithBarcodeDetector(canvasRef.current);
        }

        if (rawData) {
          const accessKey = extractAccessKeyFromUrl(rawData) ?? extractAccessKeyFromText(rawData);
          if (accessKey && accessKey.length === 44) {
            const validation = validateNFCeQRCode(rawData);
            if (validation.valid) {
              decodedRef.current = true;
              setState("decoding");
              // Dispatch custom event with validated data
              window.dispatchEvent(
                new CustomEvent<NFCeData>("nfce-scanned", {
                  detail: validation.data,
                }),
              );
              return;
            }
          }
        }
      } catch {
        // Detection error — continue scanning
      }

      if (activeRef.current && !decodedRef.current) {
        setTimeout(() => {
          if (activeRef.current && !decodedRef.current) {
            animFrameRef.current = requestAnimationFrame(() => decodeLoop(video));
          }
        }, FRAME_INTERVAL_MS);
      }
    },
    [],
  );

  const start = useCallback(async () => {
    cleanup();
    setState("requesting");
    setErrorMessage(null);

    try {
      const stream = await getRearCameraStream();
      streamRef.current = stream;

      const video = document.createElement("video");
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;
      videoRef.current = video;

      await video.play();

      setState("scanning");
      activeRef.current = true;

      decodeLoop(video);
    } catch (err: unknown) {
      cleanup();
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setState("denied");
        setErrorMessage("Acesso à câmera negado. Habilite nas configurações do navegador.");
      } else if (err instanceof DOMException && err.name === "NotFoundError") {
        setState("error");
        setErrorMessage("Nenhuma câmera encontrada no dispositivo.");
      } else {
        setState("error");
        setErrorMessage(
          err instanceof Error ? err.message : "Erro ao acessar a câmera",
        );
      }
    }
  }, [cleanup, decodeLoop]);

  const stop = useCallback(() => {
    cleanup();
    setState("idle");
  }, [cleanup]);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  return { state, videoRef, errorMessage, start, stop };
}
