/**
 * BarraLateral — menu lateral: a ação global de lote agora declara a
 * abrangência TOTAL da lista (distinta do checkbox por categoria), e o
 * botão de sala delega a abertura do diálogo ao nível da aplicação
 * (`onAbrirDialogoNovaSala`) — o diálogo vive fora do Sheet para não
 * ficar atrás do overlay do menu (z-50 vs z-[100]/z-[102]). Os fluxos
 * de criar/entrar têm suíte própria em DialogoCriarOuEntrarNaSala.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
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
    onAbrirDialogoNovaSala: vi.fn(),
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
  it("o botão de sala delega a abertura do diálogo ao nível da aplicação", () => {
    const onAbrirDialogoNovaSala = vi.fn();
    render(<BarraLateral {...props({ onAbrirDialogoNovaSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));

    expect(onAbrirDialogoNovaSala).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("heading", { name: "Nova sala ou entrar" }),
    ).not.toBeInTheDocument();
  });
});
