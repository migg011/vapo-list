import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useScannerDeNfce } from "@/ganchos/ui/useScannerDeNfce";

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

beforeEach(() => {
  resolverDaCamera = null;
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  vi.restoreAllMocks();
});

describe("useScannerDeNfce", () => {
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
