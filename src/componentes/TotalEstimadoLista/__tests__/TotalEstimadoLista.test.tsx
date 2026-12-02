import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TotalEstimadoLista } from "../TotalEstimadoLista";
import type {
  EstimativaDaLista,
  EstimativaDoItem,
} from "@/servicos/analises/estimativaDaLista";

function itemEstimado(overrides: Partial<EstimativaDoItem> = {}): EstimativaDoItem {
  return {
    itemId: "1",
    produtoChave: "produto",
    nomeProduto: "Arroz",
    categoriaId: "mercearia",
    qtyPlanejada: 1,
    precoMediano: 20,
    faixa: { min: 20, max: 20 },
    contagem: 2,
    escopoUsado: "todasLojas",
    dataMaisRecente: "2026-06-10",
    degradacao: "mediana",
    ...overrides,
  };
}

function estimativa(overrides: Partial<EstimativaDaLista> = {}): EstimativaDaLista {
  return {
    totalEstimado: 40,
    itensComEstimativa: 2,
    itensSemEstimativa: 1,
    degradacao: "mediana",
    itens: [itemEstimado({ itemId: "1" }), itemEstimado({ itemId: "2" })],
    ...overrides,
  };
}

describe("TotalEstimadoLista", () => {
  it("renderiza total formatado e contadores", () => {
    render(<TotalEstimadoLista estimativa={estimativa()} />);

    expect(screen.getByText(/R\$\s*40,00/)).toBeTruthy();
    expect(screen.getByText(/2 itens com base/)).toBeTruthy();
    expect(screen.getByText(/1 sem base/)).toBeTruthy();
  });

  it("usa singular quando há um item com base", () => {
    render(
      <TotalEstimadoLista
        estimativa={estimativa({
          itensComEstimativa: 1,
          itensSemEstimativa: 0,
          itens: [itemEstimado({ itemId: "1" })],
        })}
      />,
    );

    expect(screen.getByText(/1 item com base/)).toBeTruthy();
  });

  it("inclui o rótulo de honestidade com a contagem total", () => {
    render(<TotalEstimadoLista estimativa={estimativa()} />);

    expect(
      screen.getByText(
        "Mediana de 4 compras em lojas visitadas (última em 10/06/2026)",
      ),
    ).toBeTruthy();
  });

  it("mostra o badge de mediana por padrão", () => {
    render(<TotalEstimadoLista estimativa={estimativa()} />);

    expect(screen.getByText("mediana de 2 itens")).toBeTruthy();
  });

  it("mostra o badge 'como da última vez' quando só há uma observação", () => {
    render(
      <TotalEstimadoLista
        estimativa={estimativa({
          degradacao: "ultimaVez",
          itensComEstimativa: 1,
          itensSemEstimativa: 0,
          itens: [itemEstimado({ contagem: 1 })],
        })}
      />,
    );

    expect(screen.getByText("como da última vez")).toBeTruthy();
    expect(screen.queryByText(/mediana de .* itens/)).toBeNull();
  });

  it("não renderiza nada sem item com base", () => {
    const { container } = render(
      <TotalEstimadoLista
        estimativa={estimativa({
          totalEstimado: 0,
          itensComEstimativa: 0,
          itensSemEstimativa: 3,
          degradacao: "nenhuma",
          itens: [],
        })}
      />,
    );

    expect(container.innerHTML).toBe("");
  });
});
