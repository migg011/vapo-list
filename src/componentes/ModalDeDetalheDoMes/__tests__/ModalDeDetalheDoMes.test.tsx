import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ModalDeDetalheDoMes } from "../ModalDeDetalheDoMes";
import type { RegistroDoHistorico } from "@/tipos";

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: vi.fn() }),
}));

const CHAVE_PAULISTA = "35200627089397000106550010000012341876543210";

const REGISTRO: RegistroDoHistorico = {
  id: "2020-06",
  monthName: "junho de 2020",
  finalizedAt: 1,
  totalSpent: 12.5,
  totalProjected: 20,
  itemsCount: 1,
  items: [
    {
      id: `nfce-${CHAVE_PAULISTA}-L0`,
      name: "Leite integral 1 l",
      categoryId: "laticinios",
      qty: 2,
      status: "bought",
      totalPrice: 12.5,
    },
  ],
  notasFiscais: [
    { chaveDeAcesso: CHAVE_PAULISTA, quantidadeDeItens: 1, total: 12.5 },
  ],
  categoryTotals: {
    laticinios: { name: "Frios", color: "#42A5F5", spent: 12.5, projected: 20 },
  },
};

describe("ModalDeDetalheDoMes — nota fiscal do mês", () => {
  it("abre os detalhes da nota registrada no mês", () => {
    render(<ModalDeDetalheDoMes open onOpenChange={() => undefined} record={REGISTRO} />);

    fireEvent.click(screen.getByRole("button", { name: "Ver nota fiscal" }));

    expect(screen.getByRole("heading", { name: "Nota fiscal de junho de 2020" })).toBeInTheDocument();
    expect(screen.getByText("27.089.397/0001-06")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Consultar na SEFAZ/ })).toHaveAttribute(
      "href",
      `https://www.nfce.fazenda.sp.gov.br/consulta?q=${CHAVE_PAULISTA}`,
    );
  });

  it("abre direto na nota recebida por prop, com as três abas", () => {
    render(
      <ModalDeDetalheDoMes
        open
        onOpenChange={() => undefined}
        record={REGISTRO}
        nota={REGISTRO.notasFiscais?.[0] ?? null}
      />,
    );

    expect(screen.getByRole("tab", { name: "Metadados" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Compra" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Conferência" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Voltar ao resumo do mês/ })).not.toBeInTheDocument();
  });

  it("mostra os itens fiscais na aba Compra", () => {
    render(
      <ModalDeDetalheDoMes
        open
        onOpenChange={() => undefined}
        record={REGISTRO}
        nota={REGISTRO.notasFiscais?.[0] ?? null}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Compra" }));

    expect(screen.getByText("Leite integral 1 l")).toBeInTheDocument();
  });

  it("oferece trazer os itens da compra para a lista na aba Compra", async () => {
    const aoTrazerItens = vi.fn().mockResolvedValue({ trazidos: 1, falhas: 0 });

    render(
      <ModalDeDetalheDoMes
        open
        onOpenChange={() => undefined}
        record={REGISTRO}
        nota={REGISTRO.notasFiscais?.[0] ?? null}
        aoTrazerItens={aoTrazerItens}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Compra" }));
    fireEvent.click(screen.getByRole("button", { name: /Trazer itens para a lista/ }));

    expect(
      screen.getByRole("heading", { name: "Trazer itens para a lista" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Leite integral 1 l/ })).not.toBeChecked();
  });

  it("volta ao resumo do mês quando a nota foi aberta de dentro do modal", () => {
    render(<ModalDeDetalheDoMes open onOpenChange={() => undefined} record={REGISTRO} />);

    fireEvent.click(screen.getByRole("button", { name: "Ver nota fiscal" }));
    fireEvent.click(screen.getByRole("button", { name: /Voltar ao resumo do mês/ }));

    expect(screen.getByRole("heading", { name: "Resumo do mês de junho de 2020" })).toBeInTheDocument();
  });
});
