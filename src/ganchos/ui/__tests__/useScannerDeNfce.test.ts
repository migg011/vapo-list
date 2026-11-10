import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useScannerDeNfce } from "@/ganchos/ui/useScannerDeNfce";
import {
  QR_DA_NFCE_SEM_PROTOCOLO,
  renderizarQuadroDeNfce,
  URL_DA_NFCE_DE_TESTE,
} from "./quadroDeNfceDoAmazonas";

interface TrackDeTeste {
  stop: ReturnType<typeof vi.fn>;
  getCapabilities: () => Record<string, unknown>;
  applyConstraints: () => Promise<void>;
}

let resolverDaCamera: ((stream: MediaStream) => void) | null = null;

// jsdom não tem getUserMedia: o stub instalado por teste devolve uma
// Promise controlada para produzir a corrida de câmera pendente.
function instalarStubDeCamera(opcao: { pendente?: boolean } = {}): { track: TrackDeTeste } {
  const track: TrackDeTeste = {
    stop: vi.fn(),
    getCapabilities: () => ({}),
    applyConstraints: vi.fn().mockResolvedValue(undefined),
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;

  const getUserMedia = vi
    .fn()
    .mockImplementation(
      () =>
        new Promise<MediaStream>((resolve) => {
          if (opcao.pendente) {
            resolverDaCamera = resolve;
          } else {
            resolve(stream);
          }
        })
    );

  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });

  return { track };
}

type ImagemDoQuadro = Pick<ImageData, "data" | "width" | "height">;

interface CanvasDeTeste {
  desenharQuadro: Mock<CanvasRenderingContext2D["drawImage"]>;
  lerQuadro: Mock<() => ImagemDoQuadro>;
}

function prepararQuadroDeCamera(): CanvasDeTeste {
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(720);
  vi.spyOn(HTMLVideoElement.prototype, "readyState", "get").mockReturnValue(2);
  const desenharQuadro = vi.fn<CanvasRenderingContext2D["drawImage"]>();
  const lerQuadro = vi.fn((): ImagemDoQuadro => ({
    data: new Uint8ClampedArray(8 * 8 * 4).fill(255), width: 8, height: 8,
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: desenharQuadro,
    getImageData: lerQuadro,
  } as unknown as CanvasRenderingContext2D);
  return { desenharQuadro, lerQuadro };
}

function renderizarUltimoQuadro(
  desenharQuadro: CanvasDeTeste["desenharQuadro"],
  formato?: Parameters<typeof renderizarQuadroDeNfce>[2],
): ImagemDoQuadro {
  const desenho = desenharQuadro.mock.lastCall;
  if (!desenho) throw new Error("A câmera deve desenhar um quadro antes da leitura");
  const [, esquerda, topo, larguraDaOrigem, alturaDaOrigem, , , largura, altura] = desenho;
  return renderizarQuadroDeNfce(
    { esquerda, topo, largura: larguraDaOrigem, altura: alturaDaOrigem },
    { largura, altura },
    formato,
  );
}

beforeEach(() => {
  resolverDaCamera = null;
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useScannerDeNfce", () => {
  it("exibe o motivo quando a câmera lê um QR Code inválido e aceita a próxima NFC-e", async () => {
    instalarStubDeCamera();
    vi.useFakeTimers();
    const chave = `13${"1".repeat(42)}`;
    const urlDaNota = `https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${chave}|3|1`;
    const detectar = vi.fn()
      .mockResolvedValueOnce([{ format: "qr_code", rawValue: "https://exemplo.com" }])
      .mockResolvedValueOnce([{ format: "qr_code", rawValue: urlDaNota }]);
    vi.stubGlobal("BarcodeDetector", class { detect = detectar; });
    prepararQuadroDeCamera();
    const receberNota = vi.fn();
    window.addEventListener("nfce-scanned", receberNota);

    try {
      const { result } = renderHook(() => useScannerDeNfce());
      await act(async () => { await result.current.start(); });

      expect(result.current.state).toBe("scanning");
      expect(result.current.errorMessage).toContain("QR Code não é de uma NFC-e");
      expect(receberNota).not.toHaveBeenCalled();

      await act(async () => { await vi.advanceTimersByTimeAsync(200); });

      expect(result.current.state).toBe("decoding");
      expect(result.current.errorMessage).toBeNull();
      expect(receberNota).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        detail: expect.objectContaining({ accessKey: chave, url: urlDaNota }),
      }));
    } finally {
      window.removeEventListener("nfce-scanned", receberNota);
    }
  });

  it("alterna o quadro inteiro reduzido com um recorte central na resolução da câmera", async () => {
    instalarStubDeCamera();
    vi.useFakeTimers();
    vi.stubGlobal("BarcodeDetector", class { async detect() { return []; } });
    const { desenharQuadro } = prepararQuadroDeCamera();
    const { result } = renderHook(() => useScannerDeNfce());
    await act(async () => { await result.current.start(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });

    const video = result.current.videoRef.current;
    expect(desenharQuadro).toHaveBeenNthCalledWith(1, video, 0, 0, 1280, 720, 0, 0, 480, 270);
    expect(desenharQuadro).toHaveBeenNthCalledWith(2, video, 400, 120, 480, 480, 0, 0, 480, 480);
    expect(desenharQuadro).toHaveBeenNthCalledWith(3, video, 400, 120, 480, 480, 0, 0, 384, 384);
    expect(desenharQuadro).toHaveBeenNthCalledWith(5, video, 0, 0, 1280, 720, 0, 0, 480, 270);
    expect(result.current.state).toBe("scanning");
  });

  it("decodifica um QR pequeno da SEFAZ-AM que fica ilegível no quadro inteiro reduzido", async () => {
    instalarStubDeCamera();
    vi.useFakeTimers();
    vi.stubGlobal("BarcodeDetector", undefined);
    const { desenharQuadro, lerQuadro } = prepararQuadroDeCamera();
    lerQuadro.mockImplementation(() => renderizarUltimoQuadro(desenharQuadro));
    const receberNota = vi.fn();
    window.addEventListener("nfce-scanned", receberNota);

    try {
      const { result } = renderHook(() => useScannerDeNfce());
      await act(async () => { await result.current.start(); });

      expect(lerQuadro).toHaveBeenCalledTimes(1);
      expect(receberNota).not.toHaveBeenCalled();
      expect(result.current.state).toBe("scanning");

      await act(async () => { await vi.advanceTimersByTimeAsync(200); });

      expect(receberNota).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        detail: expect.objectContaining({ state: "AM", url: URL_DA_NFCE_DE_TESTE }),
      }));
      expect(result.current.state).toBe("decoding");
    } finally {
      window.removeEventListener("nfce-scanned", receberNota);
    }
  });

  it("lê um QR com pouco contraste dentro da moldura em um vídeo recortado pela prévia", async () => {
    instalarStubDeCamera();
    vi.useFakeTimers();
    vi.stubGlobal("BarcodeDetector", undefined);
    vi.spyOn(HTMLVideoElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 480, height: 360 } as DOMRect);
    const moldura = document.createElement("div");
    vi.spyOn(moldura, "getBoundingClientRect").mockReturnValue({ width: 300, height: 300 } as DOMRect);
    const { desenharQuadro, lerQuadro } = prepararQuadroDeCamera();
    lerQuadro.mockImplementation(() => {
      const quadro = renderizarUltimoQuadro(desenharQuadro);
      for (let indice = 0; indice < quadro.data.length; indice += 4) {
        const luminancia = quadro.data[indice] === 0 ? 140 : 151;
        quadro.data.fill(luminancia, indice, indice + 3);
      }
      return quadro;
    });
    const receberNota = vi.fn();
    window.addEventListener("nfce-scanned", receberNota);

    try {
      const { result } = renderHook(() => useScannerDeNfce({ current: moldura }));
      await act(async () => { await result.current.start(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });

      const video = result.current.videoRef.current;
      expect(desenharQuadro).toHaveBeenNthCalledWith(2, video, 340, 60, 600, 600, 0, 0, 600, 600);
      expect(receberNota).not.toHaveBeenCalled();

      await act(async () => { await vi.advanceTimersByTimeAsync(200); });

      expect(receberNota).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        detail: expect.objectContaining({ state: "AM", url: URL_DA_NFCE_DE_TESTE }),
      }));
    } finally {
      window.removeEventListener("nfce-scanned", receberNota);
    }
  });

  it("lê um QR da SEFAZ-AM de lado e completa o HTTPS antes da consulta", async () => {
    instalarStubDeCamera();
    vi.useFakeTimers();
    vi.stubGlobal("BarcodeDetector", undefined);
    const { desenharQuadro, lerQuadro } = prepararQuadroDeCamera();
    lerQuadro.mockImplementation(() => renderizarUltimoQuadro(desenharQuadro, "semProtocolo"));
    const receberNota = vi.fn();
    window.addEventListener("nfce-scanned", receberNota);

    try {
      const { result } = renderHook(() => useScannerDeNfce());
      await act(async () => { await result.current.start(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(600); });

      expect(receberNota).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        detail: expect.objectContaining({
          state: "AM",
          raw: QR_DA_NFCE_SEM_PROTOCOLO,
          url: `https://${QR_DA_NFCE_SEM_PROTOCOLO}`,
        }),
      }));
      expect(result.current.state).toBe("decoding");
    } finally {
      window.removeEventListener("nfce-scanned", receberNota);
    }
  });

  it("liga o scanner, entra em scanning e desliga as tracks no stop", async () => {
    const { track } = instalarStubDeCamera();
    const { result } = renderHook(() => useScannerDeNfce());

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.state).toBe("scanning");

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
      video: expect.objectContaining({ facingMode: { ideal: 'environment' } }),
    }));

    act(() => {
      result.current.stop();
    });

    expect(track.stop).toHaveBeenCalled();
    expect(result.current.state).toBe("idle");
  });

  it("a promessa da câmera que resolve depois do stop para as tracks e não religa o laço", async () => {
    const { track } = instalarStubDeCamera({ pendente: true });
    const { result } = renderHook(() => useScannerDeNfce());

    let promessaStart: Promise<void> | undefined;
    act(() => {
      promessaStart = result.current.start();
    });

    act(() => {
      result.current.stop();
    });
    expect(result.current.state).toBe("idle");

    // A câmera chega DEPOIS do stop: a corrida precisa abortar (tracks
    // paradas) em vez de acender a câmera em segundo plano com o modal
    // fechado — e não pode mexer no estado da sessão encerrada.
    await act(async () => {
      const stream = {
        getTracks: () => [track],
        getVideoTracks: () => [track],
      } as unknown as MediaStream;
      resolverDaCamera?.(stream);
      await promessaStart;
    });

    expect(track.stop).toHaveBeenCalled();
    expect(result.current.state).toBe("idle");
  });

  it("uma sessão antiga não derruba o estado de uma sessão mais nova", async () => {
    const trackVelha = { stop: vi.fn() } as unknown as TrackDeTeste;
    instalarStubDeCamera({ pendente: true });
    const { result } = renderHook(() => useScannerDeNfce());

    let promessaVelha: Promise<void> | undefined;
    act(() => {
      promessaVelha = result.current.start();
    });
    const resolverVelho = resolverDaCamera;
    const streamVelho = {
      getTracks: () => [trackVelha],
      getVideoTracks: () => [trackVelha],
    } as unknown as MediaStream;

    // Reinício com a câmera da primeira sessão ainda pendente: quem vence
    // é a sessão nova.
    instalarStubDeCamera();
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.state).toBe("scanning");

    await act(async () => {
      resolverVelho?.(streamVelho);
      await promessaVelha;
    });

    // A sessão velha aborta (parando as próprias tracks) e NÃO retrocede
    // o estado nem religa o laço por cima da sessão nova.
    expect(trackVelha.stop).toHaveBeenCalled();
    expect(result.current.state).toBe("scanning");
  });
});
