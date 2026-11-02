import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import {
  ProvedorDeIntegridadeDeSessao,
  useIntegridadeDeSessao,
} from "@/contextos/ContextoDeIntegridadeDeSessao";

/* ────────────────────────── Helpers ──────────────────────── */

function Consumidor() {
  const { session, sessionKey, endSession, resetSession } =
    useIntegridadeDeSessao();

  return (
    <div>
      <span data-testid="status">{session.status}</span>
      <span data-testid="motivo">{session.reason ?? "nenhum"}</span>
      <span data-testid="chave">{sessionKey}</span>
      <button type="button" onClick={() => endSession("owner_deleted")}>
        encerrar
      </button>
      <button
        type="button"
        onClick={() => resetSession("ABCD-EFGH")}
      >
        reabrir-na-sala
      </button>
      <button type="button" onClick={() => resetSession()}>
        reabrir-no-inicio
      </button>
    </div>
  );
}

function renderizar(): void {
  render(
    <ProvedorDeIntegridadeDeSessao>
      <Consumidor />
    </ProvedorDeIntegridadeDeSessao>,
  );
}

let animacoesPendentes: FrameRequestCallback[] = [];

function executarAnimacoes(): void {
  act(() => {
    const fila = animacoesPendentes;
    animacoesPendentes = [];
    fila.forEach((callback) => callback(0));
  });
}

function textoDoStatus(): string {
  return screen.getByTestId("status").textContent ?? "";
}

beforeEach(() => {
  localStorage.clear();
  animacoesPendentes = [];
  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: FrameRequestCallback): number => {
      animacoesPendentes.push(callback);
      return animacoesPendentes.length;
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/* ────────────────────────── Tests ────────────────────────── */

describe("ContextoDeIntegridadeDeSessao — fim de sessão", () => {
  it("encerrar limpa a sala ativa e passa por ending até ended", () => {
    localStorage.setItem("sharedListId", "AAAA-AAAA");
    renderizar();

    fireEvent.click(screen.getByRole("button", { name: "encerrar" }));

    expect(localStorage.getItem("sharedListId")).toBeNull();
    expect(textoDoStatus()).toBe("ending");

    executarAnimacoes();

    expect(textoDoStatus()).toBe("ended");
    expect(screen.getByTestId("motivo").textContent).toBe("owner_deleted");
  });

  it("resetSession com próxima sala grava a chave e reabre ativa", () => {
    localStorage.setItem("sharedListId", "SALA-VELHA");
    renderizar();
    const chaveAntes = Number(screen.getByTestId("chave").textContent);

    fireEvent.click(screen.getByRole("button", { name: "reabrir-na-sala" }));

    expect(localStorage.getItem("sharedListId")).toBe("ABCD-EFGH");
    expect(textoDoStatus()).toBe("active");
    expect(screen.getByTestId("motivo").textContent).toBe("nenhum");
    expect(Number(screen.getByTestId("chave").textContent)).toBe(chaveAntes + 1);
  });

  it("resetSession sem sala deixa a sessão sem sala ativa", () => {
    localStorage.setItem("sharedListId", "SALA-VELHA");
    renderizar();

    fireEvent.click(screen.getByRole("button", { name: "reabrir-no-inicio" }));

    expect(localStorage.getItem("sharedListId")).toBeNull();
    expect(textoDoStatus()).toBe("active");
  });

  it("reset imediato cancela a transição pendente do fim de sessão", () => {
    renderizar();

    fireEvent.click(screen.getByRole("button", { name: "encerrar" }));
    expect(textoDoStatus()).toBe("ending");

    fireEvent.click(screen.getByRole("button", { name: "reabrir-na-sala" }));
    executarAnimacoes();

    // Sem o cancelamento, o requestAnimationFrame do endSession voltaria a
    // marcar a sessão como encerrada por cima da sala recém-reaberta.
    expect(textoDoStatus()).toBe("active");
    expect(localStorage.getItem("sharedListId")).toBe("ABCD-EFGH");
  });
});
