import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TotalEstimadoLista } from "../TotalEstimadoLista";
import type { EstimativaDaLista } from "@/servicos/analises/estimativaDaLista";

function estimativa(overrides: Partial<EstimativaDaLista> = {}): EstimativaDaLista {
  return {
    totalEstimado: 40,
    itensComEstimativa: 2,
    itensSemEstimativa: 1,
    degradacao: "mediana",
    itens: [],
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
        estimativa={estimativa({ itensComEstimativa: 1, itensSemEstimativa: 0 })}
      />,
    );

    expect(screen.getByText(/1 item com base/)).toBeTruthy();
  });

  it("não renderiza nada sem item com base", () => {
    const { container } = render(
      <TotalEstimadoLista
        estimativa={estimativa({
          totalEstimado: 0,
          itensComEstimativa: 0,
          itensSemEstimativa: 3,
          degradacao: "nenhuma",
        })}
      />,
    );

    expect(container.innerHTML).toBe("");
  });
});
