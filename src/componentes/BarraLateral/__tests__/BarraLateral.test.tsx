/**
 * BarraLateral — menu lateral: a ação global de lote agora declara a
 * abrangência TOTAL da lista (distinta do checkbox por categoria), e o
 * botão de sala abre o seletor dual criar/entrar com os dois caminhos
 * repassados ao gerenciador.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import BarraLateral from "@/componentes/BarraLateral/BarraLateral";

function props(overrides: Record<string, unknown> = {}) {
  return {
    open: true,
    onOpenChange: vi.fn(),
    current: "list" as const,
    onNavigate: vi.fn(),
    onExportPDF: vi.fn(),
    salas: [],
    onTrocarDeSala: vi.fn(),
    onRenomearSala: vi.fn(),
    onCriarSala: vi.fn(async () => undefined),
    onEntrarNaSala: vi.fn(async () => undefined),
    onMarkAllBought: vi.fn(),
    ...overrides,
  };
}

describe("BarraLateral — ações da lista", () => {
  it("ação global declara abrangência total da lista e fecha o menu", () => {
    const onMarkAllBought = vi.fn();
    const onOpenChange = vi.fn();
    render(<BarraLateral {...props({ onMarkAllBought, onOpenChange })} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Marcar toda a lista como comprada" }),
    );

    expect(onMarkAllBought).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("sem as ações globais, o rótulo de abrangência total não aparece", () => {
    render(<BarraLateral {...props({ onMarkAllBought: undefined })} />);

    expect(
      screen.queryByRole("button", { name: "Marcar toda a lista como comprada" }),
    ).not.toBeInTheDocument();
  });
});

describe("BarraLateral — seletor dual de sala", () => {
  it("o botão abre o diálogo com criar E entrar por código", async () => {
    render(<BarraLateral {...props()} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));

    expect(
      await screen.findByRole("heading", { name: "Nova sala ou entrar" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar nova sala" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrar com código" })).toBeInTheDocument();
  });

  it("repasse o orquestrador de entrada ao gerenciador (contrato da prop)", async () => {
    const onEntrarNaSala = vi.fn(async () => undefined);
    render(<BarraLateral {...props({ onEntrarNaSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "ABCD-EFGH" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    await waitFor(() => expect(onEntrarNaSala).toHaveBeenCalledWith("ABCD-EFGH"));
  });
});
