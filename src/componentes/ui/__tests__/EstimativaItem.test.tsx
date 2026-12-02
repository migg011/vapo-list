import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EstimativaItem } from "../EstimativaItem";
import type { EstimativaDoItem } from "@/servicos/analises/estimativaDaLista";

function estimativa(overrides: Partial<EstimativaDoItem> = {}): EstimativaDoItem {
  return {
    itemId: "1",
    produtoChave: "produto",
    nomeProduto: "Arroz",
    categoriaId: "mercearia",
    qtyPlanejada: 1,
    precoMediano: 12.5,
    faixa: { min: 12.5, max: 12.5 },
    contagem: 2,
    escopoUsado: "todasLojas",
    dataMaisRecente: "2026-06-10",
    degradacao: "mediana",
    ...overrides,
  };
}

describe("EstimativaItem", () => {
  it("renderiza o preço por unidade e o rótulo de honestidade", () => {
    render(<EstimativaItem estimativa={estimativa()} />);

    expect(screen.getByText(/R\$\s*12,50\/un/)).toBeTruthy();
    expect(
      screen.getByText(
        "Mediana de 2 compras em lojas visitadas (última em 10/06/2026)",
      ),
    ).toBeTruthy();
  });

  it("não renderiza nada sem estimativa", () => {
    const { container } = render(<EstimativaItem estimativa={null} />);
    expect(container.innerHTML).toBe("");
  });

  it("não renderiza nada quando não há preço mediano", () => {
    const { container } = render(
      <EstimativaItem estimativa={estimativa({ precoMediano: undefined })} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("é só leitura: não cria input, value nem onChange", () => {
    const { container } = render(<EstimativaItem estimativa={estimativa()} />);

    expect(container.querySelector("input")).toBeNull();
    expect(container.querySelector("[onchange]")).toBeNull();
  });

  it("mostra o badge de mediana com a contagem de compras", () => {
    render(<EstimativaItem estimativa={estimativa({ contagem: 5 })} />);

    expect(screen.getByText("mediana de 5 compras")).toBeTruthy();
  });

  it("mostra 'como da última vez' quando há uma só observação", () => {
    render(
      <EstimativaItem
        estimativa={estimativa({ contagem: 1, degradacao: "ultimaVez" })}
      />,
    );

    expect(screen.getByText("como da última vez")).toBeTruthy();
    expect(screen.queryByText(/mediana de .* compras/)).toBeNull();
  });
});
