import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

interface EstadoDeTeste {
  estaOnline: boolean;
  lastOnlineAt: number | null;
  lastOfflineAt: number | null;
  firestoreReachable: boolean;
  lastProbeAt: number | null;
  probeLatencyMs: number | null;
}

const cenario = vi.hoisted(() => ({
  estado: {
    estaOnline: true,
    lastOnlineAt: null,
    lastOfflineAt: null,
    firestoreReachable: true,
    lastProbeAt: null,
    probeLatencyMs: null,
  } as EstadoDeTeste,
  ouvintes: new Set<(estado: EstadoDeTeste) => void>(),
  showToast: vi.fn(),
}));

vi.mock("@/servicos/foraLinha/conexao", () => ({
  obterEstadoDaConexao: () => ({ ...cenario.estado }),
  aoMudarDeConexao: (fn: (estado: EstadoDeTeste) => void) => {
    cenario.ouvintes.add(fn);
    return () => {
      cenario.ouvintes.delete(fn);
    };
  },
}));

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: cenario.showToast, dismissToast: vi.fn() }),
}));

import { useEstaOnline } from "../useEstaOnline";
import { useAvisosDeConexao } from "../useAvisosDeConexao";

function notificar(estaOnline: boolean): void {
  cenario.estado = { ...cenario.estado, estaOnline };
  act(() => {
    cenario.ouvintes.forEach((fn) => fn({ ...cenario.estado }));
  });
}

describe("conexão numa fonte só", () => {
  beforeEach(() => {
    cenario.estado = { ...cenario.estado, estaOnline: true };
    cenario.showToast.mockClear();
  });

  describe("useEstaOnline", () => {
    it("começa com o estado da fonte do domínio", () => {
      cenario.estado = { ...cenario.estado, estaOnline: false };

      const { result } = renderHook(() => useEstaOnline());

      expect(result.current).toBe(false);
    });

    it("acompanha as quedas e voltas da conexão", () => {
      const { result } = renderHook(() => useEstaOnline());

      notificar(false);
      expect(result.current).toBe(false);

      notificar(true);
      expect(result.current).toBe(true);
    });

    it("uma notificação com o mesmo estado não re-renderiza", () => {
      let renders = 0;
      renderHook(() => {
        renders++;
        return useEstaOnline();
      });
      const rendersIniciais = renders;

      notificar(true);

      expect(renders).toBe(rendersIniciais);
    });

    it("cancela a inscrição ao desmontar", () => {
      const { unmount } = renderHook(() => useEstaOnline());
      expect(cenario.ouvintes.size).toBe(1);

      unmount();

      expect(cenario.ouvintes.size).toBe(0);
    });
  });

  describe("useAvisosDeConexao", () => {
    it("avisa quando a conexão cai", () => {
      renderHook(() => useAvisosDeConexao());

      notificar(false);

      expect(cenario.showToast).toHaveBeenCalledWith(
        "Conexão perdida. Tentando reconectar...",
        "erro",
        4000,
      );
    });

    it("avisa quando a conexão volta", () => {
      cenario.estado = { ...cenario.estado, estaOnline: false };
      renderHook(() => useAvisosDeConexao());

      notificar(true);

      expect(cenario.showToast).toHaveBeenCalledWith("Conexão restaurada", "sucesso", 2000);
    });

    it("não repete o aviso sem transição real", () => {
      renderHook(() => useAvisosDeConexao());

      notificar(true);

      expect(cenario.showToast).not.toHaveBeenCalled();
    });

    it("um aviso por transição, mesmo com mais de uma notificação", () => {
      renderHook(() => useAvisosDeConexao());

      notificar(false);
      notificar(false);

      expect(cenario.showToast).toHaveBeenCalledTimes(1);
    });
  });
});
