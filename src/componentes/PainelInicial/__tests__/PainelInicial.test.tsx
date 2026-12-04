import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PainelInicial } from "../PainelInicial";

const ESTATISTICAS = {
  pending: 0, bought: 2, skip: 1, total: 3, progress: 1, spent: 10, projected: 10,
};

const ACOES_VAZIAS = {
  onReportClick: () => undefined,
  onHistoryClick: () => undefined,
};

describe("painel inicial - projetado com estimativa", () => {
  it("mostra o projetado somando a estimativa dos itens sem preço", () => {
    render(
      <PainelInicial
        stats={ESTATISTICAS}
        {...ACOES_VAZIAS}
        projetadoComEstimativa={{
          projetadoReal: 10,
          projetadoEstimado: 24,
          projetadoTotal: 34,
          itensEstimados: 2,
        }}
      />,
    );

    expect(screen.getByText(/≈\s*R\$\s*34,00/)).toBeInTheDocument();
    expect(screen.getByText(/inclui ≈\s*R\$\s*24,00 estimado/)).toBeInTheDocument();
  });

  it("sem estimativa mantém o projetado real, sem sinal de aproximação", () => {
    render(
      <PainelInicial
        stats={{ ...ESTATISTICAS, spent: 0 }}
        {...ACOES_VAZIAS}
        projetadoComEstimativa={{
          projetadoReal: 10,
          projetadoEstimado: 0,
          projetadoTotal: 10,
          itensEstimados: 0,
        }}
      />,
    );

    expect(screen.getByText(/^R\$\s*10,00$/)).toBeInTheDocument();
    expect(screen.queryByText(/inclui/)).toBeNull();
    expect(screen.queryByText(/≈/)).toBeNull();
  });
});

describe("painel inicial - destaque de leitura da nota", () => {
  it("destaca o botão Escanear quando a lista terminou e a nota ainda não foi lida", () => {
    render(<PainelInicial stats={ESTATISTICAS} {...ACOES_VAZIAS} aguardandoLeituraDaNota />);

    expect(screen.getByRole("button", { name: "Escanear" })).toHaveAttribute(
      "title",
      "Lista concluída — leia a nota fiscal para registrar a compra.",
    );
  });

  it("não destaca quando ainda há item pendente", () => {
    render(<PainelInicial stats={{ ...ESTATISTICAS, pending: 1, progress: 0.66 }} {...ACOES_VAZIAS} aguardandoLeituraDaNota={false} />);

    expect(screen.getByRole("button", { name: "Escanear" })).not.toHaveAttribute("title");
  });

  it("mantém o botão Escanear clicável enquanto destacado", () => {
    const onOpenScanner = vi.fn();
    render(<PainelInicial
      stats={ESTATISTICAS}
      {...ACOES_VAZIAS}
      onOpenScanner={onOpenScanner}
      aguardandoLeituraDaNota
    />);

    fireEvent.click(screen.getByRole("button", { name: "Escanear" }));

    expect(onOpenScanner).toHaveBeenCalledTimes(1);
  });
});
