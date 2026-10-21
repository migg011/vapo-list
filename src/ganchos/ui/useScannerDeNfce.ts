import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { validarQrCodeDaNfce } from "@/servicos/nfce/validarNfce";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";

export type EstadoDoScanner = "idle" | "requesting" | "scanning" | "decoding" | "denied" | "error";

/** Shape mínimo da API experimental BarcodeDetector (não existe nas libs DOM padrão). */
interface DetectorDeBarcode {
  detect(alvo: HTMLCanvasElement): Promise<Array<{ format: string; rawValue: string }>>;
}
type ConstrutorDeDetector = new (opcoes: { formats: string[] }) => DetectorDeBarcode;

export interface ResultadoDoScannerDeNfce {
  state: EstadoDoScanner;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  errorMessage: string | null;
  hasTorch: boolean;
  torchOn: boolean;
  toggleTorch: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => void;
}

const FRAME_INTERVAL_MS = 120;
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

export function useScannerDeNfce(): ResultadoDoScannerDeNfce {
  const [state, setState] = useState<EstadoDoScanner>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number>(0);
  const activeRef = useRef(false);
  const decodedRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);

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

  const toggleTorch = useCallback(async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track || !hasTorch) return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch (erro) {
      registrarDegradacao({
        modulo: "ScannerDeNfce",
        mensagem: "Flash não suportado neste aparelho; a lanterna continua apagada.",
        causa: erro,
      });
    }
  }, [hasTorch, torchOn]);

  const decodeLoop = useCallback(
    async (video: HTMLVideoElement): Promise<void> => {
      if (!activeRef.current || decodedRef.current) return;

      // BLINDAGEM 3: readyState + dimensões — impede frames pretos
      if (
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        animFrameRef.current = requestAnimationFrame(() => decodeLoop(video));
        return;
      }

      try {
        if (!canvasRef.current || !ctxRef.current) {
          const canvas = document.createElement("canvas");
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return;
          canvasRef.current = canvas;
          ctxRef.current = ctx;
        }

        const canvas = canvasRef.current;
        const ctx = ctxRef.current;

        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }

        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        let rawData: string | null = null;

        // ENGINE 1: BarcodeDetector nativo (GPU-accelerado)
        const DetectorDeBarcode = (window as unknown as { BarcodeDetector?: ConstrutorDeDetector }).BarcodeDetector;
        if (DetectorDeBarcode) {
          try {
            const detector = new DetectorDeBarcode({ formats: ["qr_code"] });
            const barcodes = await detector.detect(canvas);
            for (const barcode of barcodes) {
              if (barcode.format === "qr_code" && barcode.rawValue) {
                rawData = barcode.rawValue;
                break;
              }
            }
          } catch (erro) {
            registrarDegradacao({
              modulo: "ScannerDeNfce",
              mensagem: "Detector nativo indisponível; o scanner segue com o fallback em JavaScript.",
              causa: erro,
              chave: "detector-nativo",
            });
          }
        }

        // ENGINE 2: jsQR fallback (JS puro — 100% compatibilidade)
        if (!rawData) {
          try {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: "dontInvert",
            });
            if (code?.data) {
              rawData = code.data;
            }
          } catch (erro) {
            registrarDegradacao({
              modulo: "ScannerDeNfce",
              mensagem: "Falha ao ler o canvas; o scanner segue escaneando.",
              causa: erro,
              chave: "leitura-do-canvas",
            });
          }
        }

        if (rawData && isScanning()) {
          const accessKey = extractAccessKeyFromUrl(rawData) ?? extractAccessKeyFromText(rawData);
          if (accessKey && accessKey.length === 44) {
            const validation = validarQrCodeDaNfce(rawData);
            if (validation.valid) {
              decodedRef.current = true;
              setState("decoding");
              if (navigator.vibrate) navigator.vibrate(150);
              window.dispatchEvent(
                new CustomEvent<DadosDaNfce>("nfce-scanned", {
                  detail: validation.data,
                }),
              );
              return;
            }
          }
        }
      } catch (erro) {
        registrarDegradacao({
          modulo: "ScannerDeNfce",
          mensagem: "Falha na detecção; o scanner segue escaneando.",
          causa: erro,
          chave: "deteccao",
        });
      }

      if (activeRef.current && !decodedRef.current) {
        animFrameRef.current = requestAnimationFrame(() => {
          setTimeout(() => {
            if (activeRef.current && !decodedRef.current) {
              decodeLoop(video);
            }
          }, FRAME_INTERVAL_MS);
        });
      }
    },
    [],
  );

  function isScanning(): boolean {
    return activeRef.current && !decodedRef.current;
  }

  const start = useCallback(async () => {
    cleanup();
    setState("requesting");
    setErrorMessage(null);
    setHasTorch(false);
    setTorchOn(false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("getUserMedia não suportado");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;

      const video = document.createElement("video");
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;
      videoRef.current = video;

      await video.play();

      // BLINDAGEM 1: Foco contínuo pós-stream (macro em papel térmico)
      const track = stream.getVideoTracks()[0];
      if (track) {
        try {
          const capabilities = track.getCapabilities() as Record<string, unknown>;
          if ("focusMode" in capabilities) {
            await track.applyConstraints({
              advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet],
            });
          }
          if ("torch" in capabilities) {
            setHasTorch(true);
          }
        } catch (erro) {
          registrarDegradacao({
            modulo: "ScannerDeNfce",
            mensagem: "Restrições de foco ou flash não suportadas; a câmera usa o padrão.",
            causa: erro,
          });
        }
      }

      setState("scanning");
      activeRef.current = true;

      decodeLoop(video);
    } catch (err: unknown) {
      cleanup();
      const errorName = err instanceof Error ? err.name : "";
      if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
        setState("denied");
        setErrorMessage("Permissão de câmera negada. Verifique as configurações do navegador.");
      } else if (errorName === "NotFoundError" || errorName === "OverconstrainedError") {
        setState("error");
        setErrorMessage("Nenhuma câmera traseira compatível foi encontrada.");
      } else {
        setState("error");
        setErrorMessage(err instanceof Error ? err.message : "Erro ao acessar a câmera");
      }
    }
  }, [cleanup, decodeLoop]);

  const stop = useCallback(() => {
    cleanup();
    setState("idle");
    setHasTorch(false);
    setTorchOn(false);
  }, [cleanup]);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  return { state, videoRef, errorMessage, hasTorch, torchOn, toggleTorch, start, stop };
}
