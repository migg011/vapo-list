import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ItemDoHistorico, NotaFiscalDoHistorico } from "@/tipos";
import { CompraImutavel } from "../CompraImutavel";

function nota(overrides: Partial<NotaFiscalDoHistorico> = {}): NotaFiscalDoHistorico {
  return {
    chaveDeAcesso: `35${"1".repeat(42)}`,
    quantidadeDeItens: 2,
    total: 30,
    nomeDaLoja: "MERCADO CENTRAL",
    dataDeEmissao: "2026-06-02",
    ...overrides,
  };
}

function item(overrides: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return {
    id: "f1",
    name: "ARROZ TIPO 1 5KG",
    categoryId: "mercearia",
    qty: 1,
    status: "bought",
    price: 20,
    totalPrice: 20,
    ...overrides,
  };
}

describe("CompraImutavel", () => {
  it("mostra nome fiscal, quantidade, preço unitário e total de cada item", () => {
    render(
      <CompraImutavel
        nota={nota()}
        itens={[
          item(),
          item({ id: "f2", name: "FEIJAO CARIOCA", qty: 2, price: 5, totalPrice: 10 }),
        ]}
      />,
    );

    expect(screen.getByText("ARROZ TIPO 1 5KG")).toBeTruthy();
    expect(screen.getByText("FEIJAO CARIOCA")).toBeTruthy();
    expect(screen.getAllByText(/R\$\s*20,00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/R\$\s*10,00/)).toBeTruthy();
  });

  it("mostra o total da nota no rodapé", () => {
    render(<CompraImutavel nota={nota({ total: 42.5 })} itens={[item()]} />);

    expect(screen.getByLabelText(/Total da nota R\$\s*42,50/)).toBeTruthy();
  });

  it("mostra a data formatada e o nome da loja no cabeçalho", () => {
    render(<CompraImutavel nota={nota()} itens={[item()]} />);

    expect(screen.getByText(/em 02\/06\/2026/)).toBeTruthy();
    expect(screen.getByText(/na MERCADO CENTRAL/)).toBeTruthy();
  });

  it("não renderiza controles de edição", () => {
    const { container } = render(<CompraImutavel nota={nota()} itens={[item()]} />);

    expect(container.querySelector("input")).toBeNull();
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("select")).toBeNull();
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("avisa quando os itens fiscais não foram guardados", () => {
    render(<CompraImutavel nota={nota()} itens={[]} />);

    expect(
      screen.getByText("Os itens fiscais desta nota não foram guardados."),
    ).toBeTruthy();
  });

  it("omite o contexto quando a nota não tem loja nem data", () => {
    render(
      <CompraImutavel
        nota={nota({ nomeDaLoja: undefined, dataDeEmissao: undefined })}
        itens={[item()]}
      />,
    );

    expect(screen.getByText("Compra realizada")).toBeTruthy();
    expect(screen.queryByText(/^em /)).toBeNull();
    expect(screen.queryByText(/^na /)).toBeNull();
  });
});
