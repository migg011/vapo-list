import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RotuloHonestidade } from "../RotuloHonestidade";

describe("RotuloHonestidade", () => {
  it("sem contagem: diz que não há base", () => {
    render(
      <RotuloHonestidade
        contagem={0}
        escopoUsado="mesmaLoja"
        dataMaisRecente="2026-10-15"
      />,
    );

    expect(screen.getByText("Sem base de preços para este item")).toBeTruthy();
  });

  it("uma compra na mesma loja", () => {
    render(
      <RotuloHonestidade
        contagem={1}
        escopoUsado="mesmaLoja"
        dataMaisRecente="2026-10-15"
      />,
    );

    expect(
      screen.getByText("Baseado em 1 compra nesta loja em 15/10/2026"),
    ).toBeTruthy();
  });

  it("mediana em lojas visitadas", () => {
    render(
      <RotuloHonestidade
        contagem={5}
        escopoUsado="todasLojas"
        dataMaisRecente="2026-11-01"
      />,
    );

    expect(
      screen.getByText(
        "Mediana de 5 compras em lojas visitadas (última em 01/11/2026)",
      ),
    ).toBeTruthy();
  });

  it("mediana na categoria", () => {
    render(
      <RotuloHonestidade
        contagem={3}
        escopoUsado="categoria"
        dataMaisRecente="2026-09-20"
      />,
    );

    expect(
      screen.getByText("Mediana de 3 compras na categoria (última em 20/09/2026)"),
    ).toBeTruthy();
  });

  it("anexa a loja da compra mais recente quando ela é conhecida", () => {
    render(
      <RotuloHonestidade
        contagem={5}
        escopoUsado="todasLojas"
        dataMaisRecente="2026-11-01"
        nomeDaLoja="Atacadão Centro"
      />,
    );

    expect(
      screen.getByText(
        "Mediana de 5 compras em lojas visitadas (última em 01/11/2026) · Atacadão Centro",
      ),
    ).toBeTruthy();
  });

  it("mostra a faixa mín–máx quando a amplitude é relevante", () => {
    render(
      <RotuloHonestidade
        contagem={6}
        escopoUsado="todasLojas"
        dataMaisRecente="2026-11-01"
        faixaMinima={9.99}
        faixaMaxima={14.99}
      />,
    );

    expect(
      screen.getByText(
        "Mediana de 6 compras em lojas visitadas (última em 01/11/2026) · faixa R$ 9,99–R$ 14,99",
      ),
    ).toBeTruthy();
  });

  it("não mostra a faixa quando os preços quase não variam", () => {
    render(
      <RotuloHonestidade
        contagem={6}
        escopoUsado="todasLojas"
        dataMaisRecente="2026-11-01"
        faixaMinima={9.99}
        faixaMaxima={10.99}
      />,
    );

    expect(screen.queryByText(/faixa/)).toBeNull();
  });

  it("expõe o texto completo no aria-label e no title", () => {
    const { container } = render(
      <RotuloHonestidade
        contagem={1}
        escopoUsado="mesmaLoja"
        dataMaisRecente="2026-10-15"
      />,
    );
    const rotulo = container.querySelector("span");

    expect(rotulo?.getAttribute("aria-label")).toBe(
      "Baseado em 1 compra nesta loja em 15/10/2026",
    );
    expect(rotulo?.getAttribute("title")).toBe(
      "Baseado em 1 compra nesta loja em 15/10/2026",
    );
  });
});
