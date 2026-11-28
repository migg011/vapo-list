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
});
