import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ModalDeSessaoEncerrada } from "@/componentes/ModalDeSessaoEncerrada/ModalDeSessaoEncerrada";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";

/* ────────────────────────── Mocks ────────────────────────── */

const { estado, mockResetSession } = vi.hoisted(() => ({
  estado: {
    status: "ended" as "active" | "ending" | "ended",
    reason: "owner_deleted" as "owner_deleted" | "not_found" | null,
  },
  mockResetSession: vi.fn(),
}));

vi.mock("@/contextos/ContextoDeIntegridadeDeSessao", () => ({
  useIntegridadeDeSessao: () => ({
    session: { status: estado.status, reason: estado.reason },
    resetSession: mockResetSession,
  }),
}));

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: vi.fn() }),
}));

/* ────────────────────────── Helpers ──────────────────────── */

function sala(idDaSala: string, rotulo: string): SalaDoIndice {
  return { idDaSala, rotulo, papel: "dono", criadaEm: 1, atualizadaEm: 1 };
}

const MERCADO = sala("AAAA-AAAA", "mercado");

beforeEach(() => {
  vi.clearAllMocks();
  estado.status = "ended";
  estado.reason = "owner_deleted";
  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: FrameRequestCallback): number => {
      callback(0);
      return 0;
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/* ────────────────────────── Tests ────────────────────────── */

describe("ModalDeSessaoEncerrada — próxima sala", () => {
  it("com outra sala no índice, o botão leva direto para ela", () => {
    render(<ModalDeSessaoEncerrada proximaSala={MERCADO} />);

    const botao = screen.getByRole("button", { name: /Ir para mercado/ });
    fireEvent.click(botao);

    expect(mockResetSession).toHaveBeenCalledWith("AAAA-AAAA");
  });

  it("sem outra sala, o botão volta para o início", () => {
    render(<ModalDeSessaoEncerrada proximaSala={null} />);

    const botao = screen.getByRole("button", { name: /Ir para início/ });
    fireEvent.click(botao);

    expect(mockResetSession).toHaveBeenCalledWith(undefined);
  });

  it("sem a prop, o botão também volta para o início", () => {
    render(<ModalDeSessaoEncerrada />);

    fireEvent.click(screen.getByRole("button", { name: /Ir para início/ }));

    expect(mockResetSession).toHaveBeenCalledWith(undefined);
  });

  it("sessão ativa não renderiza nada", () => {
    estado.status = "active";
    estado.reason = null;

    render(<ModalDeSessaoEncerrada proximaSala={MERCADO} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sala inexistente mostra o texto próprio do motivo", () => {
    estado.reason = "not_found";

    render(<ModalDeSessaoEncerrada />);

    expect(screen.getByText("Lista indisponível")).toBeInTheDocument();
  });
});
