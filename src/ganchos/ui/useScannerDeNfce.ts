import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { realcarContrasteDoQr } from "@/servicos/nfce/contrasteDoQr";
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
const LADO_MAXIMO_DE_DECODIFICACAO = 480;
const LADO_MAXIMO_DA_MOLDURA = 768;

type TentativaDeLeitura = "inteiro" | "moldura" | "contraste" | "contrasteAproximado";

const PROXIMA_TENTATIVA: Record<TentativaDeLeitura, TentativaDeLeitura> = {
  inteiro: "moldura",
  moldura: "contraste",
  contraste: "contrasteAproximado",
  contrasteAproximado: "inteiro",
};

interface QuadroDeDecodificacao {
  esquerda: number;
  topo: number;
  larguraDaOrigem: number;
  alturaDaOrigem: number;
  largura: number;
  altura: number;
}

function calcularRecorteDaMoldura(
  video: HTMLVideoElement,
  moldura: HTMLElement | null,
  tentativa: TentativaDeLeitura,
): QuadroDeDecodificacao {
  const videoVisivel = video.getBoundingClientRect();
  const guia = moldura?.getBoundingClientRect();
  const ladoDoVideo = Math.min(video.videoWidth, video.videoHeight);
  let ladoDaOrigem = Math.min(ladoDoVideo, LADO_MAXIMO_DE_DECODIFICACAO);

  if (guia?.width && guia.height && videoVisivel.width && videoVisivel.height) {
    // object-fit: cover recorta o vídeo renderizado antes de desenhar a moldura sobre ele.
    const escalaDaPrevia = Math.max(
      videoVisivel.width / video.videoWidth,
      videoVisivel.height / video.videoHeight,
    );
    ladoDaOrigem = Math.min(ladoDoVideo, Math.min(guia.width, guia.height) / escalaDaPrevia);
  }

  const lado = tentativa === "moldura"
    ? Math.max(1, Math.min(LADO_MAXIMO_DA_MOLDURA, Math.round(ladoDaOrigem)))
    : tentativa === "contraste" ? 384 : 352;
  if (tentativa === "contrasteAproximado") ladoDaOrigem *= 0.9;

  return {
    esquerda: (video.videoWidth - ladoDaOrigem) / 2,
    topo: (video.videoHeight - ladoDaOrigem) / 2,
    larguraDaOrigem: ladoDaOrigem,
    alturaDaOrigem: ladoDaOrigem,
    largura: lado,
    altura: lado,
  };
}

function calcularQuadroDeDecodificacao(
  video: HTMLVideoElement,
  moldura: HTMLElement | null,
  tentativa: TentativaDeLeitura,
): QuadroDeDecodificacao {
  if (tentativa !== "inteiro") {
    return calcularRecorteDaMoldura(video, moldura, tentativa);
  }
  const { videoWidth: larguraDoVideo, videoHeight: alturaDoVideo } = video;
  const escala = Math.min(
    1,
    LADO_MAXIMO_DE_DECODIFICACAO / Math.max(larguraDoVideo, alturaDoVideo)
  );
  return {
    esquerda: 0,
    topo: 0,
    larguraDaOrigem: larguraDoVideo,
    alturaDaOrigem: alturaDoVideo,
    largura: Math.max(1, Math.round(larguraDoVideo * escala)),
    altura: Math.max(1, Math.round(alturaDoVideo * escala)),
  };
}

export function useScannerDeNfce(molduraRef?: React.RefObject<HTMLElement | null>): ResultadoDoScannerDeNfce {
  const [state, setState] = useState<EstadoDoScanner>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number>(0);
  const activeRef = useRef(false);
  const decodedRef = useRef(false);
  // Contador de geração: toda invalidação (stop, seção nova, unmount) avança
  // o contador, e as promessas pendentes da câmera comparam a própria
  // geração ao resolver. Sem isso, o usuário que fecha o modal com o
  // getUserMedia no ar acabava com a câmera acesa em segundo plano quando
  // a promessa resolvia depois do stop.
  const geracaoRef = useRef(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  // O detector nativo é sem estado (formats fixa): recriá-lo por moldura
  // só alimentava o GC no laço quente. A instância vive entre sessões.
  const detectorRef = useRef<DetectorDeBarcode | null>(null);

  const cleanup = useCallback(() => {
    geracaoRef.current++;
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

    // O elemento sai do DOM antes de ser anulado: attachVideo só confere a
    // ref nova, então um <video> morto que ficasse no container empilhava
    // uma segunda imagem preta na reabertura do scanner.
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.remove();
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
    async (
      video: HTMLVideoElement,
      geracao: number,
      tentativa: TentativaDeLeitura = "inteiro",
    ): Promise<void> => {
      if (
        !activeRef.current ||
        decodedRef.current ||
        geracaoRef.current !== geracao
      ) {
        return;
      }

      // O agendamento checa a geração nas duas pontas: uma moldura que
      // termina DEPOIS de stop/restart não pode religar o laço da sessão
      // antiga.
      const agendaProximaMoldura = (proximaTentativa: TentativaDeLeitura): void => {
        if (activeRef.current && !decodedRef.current && geracaoRef.current === geracao) {
          animFrameRef.current = requestAnimationFrame(() => {
            setTimeout(() => {
              if (activeRef.current && !decodedRef.current && geracaoRef.current === geracao) {
                decodeLoop(video, geracao, proximaTentativa);
              }
            }, FRAME_INTERVAL_MS);
          });
        }
      };

      // BLINDAGEM 3: readyState + dimensões — impede frames pretos
      if (
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        agendaProximaMoldura(tentativa);
        return;
      }

      try {
        if (!canvasRef.current || !ctxRef.current) {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          // Sem contexto o canvas é inútil — mas a falha pode ser
          // transitória: melhor tentar a próxima moldura do que matar o
          // laço em silêncio com o estado preso em "scanning".
          if (!ctx) {
            registrarDegradacao({
              modulo: "ScannerDeNfce",
              mensagem: "Contexto 2D do canvas indisponível; a decodificação volta a ser tentada na próxima moldura.",
              chave: "contexto-do-canvas",
            });
            agendaProximaMoldura(tentativa);
            return;
          }
          canvasRef.current = canvas;
          ctxRef.current = ctx;
        }

        const canvas = canvasRef.current;
        const ctx = ctxRef.current;

        const quadro = calcularQuadroDeDecodificacao(video, molduraRef?.current ?? null, tentativa);
        if (canvas.width !== quadro.largura) canvas.width = quadro.largura;
        if (canvas.height !== quadro.altura) canvas.height = quadro.altura;
        ctx.drawImage(
          video, quadro.esquerda, quadro.topo, quadro.larguraDaOrigem, quadro.alturaDaOrigem,
          0, 0, quadro.largura, quadro.altura,
        );

        let rawData: string | null = null;

        // ENGINE 1: BarcodeDetector nativo (GPU-accelerado) — instância
        // única: o construtor é sem estado (formats fixa), recriá-lo por
        // moldura só alimentava o GC no laço quente.
        const DetectorDeBarcode = (window as unknown as { BarcodeDetector?: ConstrutorDeDetector }).BarcodeDetector;
        if (!detectorRef.current && DetectorDeBarcode) {
          try {
            detectorRef.current = new DetectorDeBarcode({ formats: ["qr_code"] });
          } catch (erro) {
            detectorRef.current = null;
            registrarDegradacao({
              modulo: "ScannerDeNfce",
              mensagem: "O detector nativo não aceitou a configuração; o scanner segue com o fallback em JavaScript.",
              causa: erro,
              chave: "configuracao-do-detector-nativo",
            });
          }
        }
        const detector = detectorRef.current;
        const tentarComContraste = tentativa === "contraste" || tentativa === "contrasteAproximado";
        if (detector && !tentarComContraste) {
          try {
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
            if (tentarComContraste) realcarContrasteDoQr(imageData.data);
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

        if (rawData && activeRef.current && !decodedRef.current && geracaoRef.current === geracao) {
          const validacao = validarQrCodeDaNfce(rawData);
          if (validacao.valid) {
            decodedRef.current = true;
            setErrorMessage(null);
            setState("decoding");
            if (navigator.vibrate) navigator.vibrate(150);
            window.dispatchEvent(
              new CustomEvent<DadosDaNfce>("nfce-scanned", {
                detail: validacao.data,
              }),
            );
            return;
          }
          setErrorMessage(validacao.error);
        }
      } catch (erro) {
        registrarDegradacao({
          modulo: "ScannerDeNfce",
          mensagem: "Falha na detecção; o scanner segue escaneando.",
          causa: erro,
          chave: "deteccao",
        });
      }

      agendaProximaMoldura(PROXIMA_TENTATIVA[tentativa]);
    },
    [molduraRef],
  );

  const start = useCallback(async () => {
    cleanup();
    const geracao = geracaoRef.current;
    setState("requesting");
    setErrorMessage(null);
    setHasTorch(false);
    setTorchOn(false);

    // Sessão vencida: o stop/reinício aconteceu enquanto uma promessa
    // pendia. As tracks do stream que acabou de chegar são paradas aqui
    // (o cleanup não as viu — streamRef ainda era null) e nada do estado
    // de uma sessão mais nova é sobrescrito.
    const abandonarSessaoVencida = (streamVencida: MediaStream): void => {
      streamVencida.getTracks().forEach((t) => t.stop());
    };

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("getUserMedia não suportado");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (geracaoRef.current !== geracao) {
        abandonarSessaoVencida(stream);
        return;
      }

      streamRef.current = stream;

      const video = document.createElement("video");
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;
      videoRef.current = video;

      await video.play();

      if (geracaoRef.current !== geracao) {
        abandonarSessaoVencida(stream);
        return;
      }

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

      // Sem esta última checagem, o await das restrições de câmera seria
      // o ponto onde um stop/reinício ressuscitaria a sessão antiga.
      if (geracaoRef.current !== geracao) {
        abandonarSessaoVencida(stream);
        return;
      }

      setState("scanning");
      activeRef.current = true;

      decodeLoop(video, geracao);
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
