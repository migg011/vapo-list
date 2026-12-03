import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RegistroDoHistorico } from "@/tipos";
import TelaDeHistorico from "../TelaDeHistorico";

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: vi.fn() }),
}));

const CHAVE_A = "35200627089397000106550010000012341876543210";
const CHAVE_B = "35200627089397000106550010000098765432109876";

const REGISTRO: RegistroDoHistorico = {
  id: "2020-06",
  monthName: "junho de 2020",
  finalizedAt: 1,
  totalSpent: 30.5,
  totalProjected: 40,
  itemsCount: 2,
  items: [
    {
      id: `nfce-${CHAVE_A}-L0`,
      name: "Leite integral 1 l",
      categoryId: "laticinios",
      qty: 2,
      status: "bought",
      totalPrice: 12.5,
    },
    {
      id: `nfce-${CHAVE_B}-L0`,
      name: "Café torrado 500 g",
      categoryId: "mercearia",
      qty: 1,
      status: "bought",
      totalPrice: 18,
    },
  ],
  notasFiscais: [
    {
      chaveDeAcesso: CHAVE_A,
      quantidadeDeItens: 1,
      total: 12.5,
      nomeDaLoja: "MERCADO CENTRAL",
      dataDeEmissao: "2020-06-02",
    },
    {
      chaveDeAcesso: CHAVE_B,
      quantidadeDeItens: 1,
      total: 18,
      nomeDaLoja: "PADARIA DO ZÉ",
      dataDeEmissao: "2020-06-20",
    },
  ],
  categoryTotals: {
    laticinios: { name: "Frios", color: "#42A5F5", spent: 12.5, projected: 20 },
  },
};

describe("TelaDeHistorico — navegação mês → nota → compra", () => {
  it("lista cada nota do mês como botão com loja, data, total e itens", () => {
    render(<TelaDeHistorico history={[REGISTRO]} />);

    expect(screen.getByText("MERCADO CENTRAL")).toBeInTheDocument();
    expect(screen.getByText("02/06/2020 · 1 item")).toBeInTheDocument();
    expect(screen.getByText("PADARIA DO ZÉ")).toBeInTheDocument();
    expect(screen.getByText("20/06/2020 · 1 item")).toBeInTheDocument();
  });

  it("abre o modal na nota escolhida", () => {
    render(<TelaDeHistorico history={[REGISTRO]} />);

    fireEvent.click(screen.getByRole("button", { name: /MERCADO CENTRAL/ }));

    expect(screen.getByRole("heading", { name: "Nota fiscal de junho de 2020" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Metadados" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("27.089.397/0001-06")).toBeInTheDocument();
  });

  it("abre a outra nota quando o botão dela é escolhido", () => {
    render(<TelaDeHistorico history={[REGISTRO]} />);

    fireEvent.click(screen.getByRole("button", { name: /PADARIA DO ZÉ/ }));

    expect(screen.getByText("PADARIA DO ZÉ · 20/06/2020")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Compra" })).toBeInTheDocument();
  });

  it("mantém o resumo do mês quando o olho é clicado", () => {
    render(<TelaDeHistorico history={[REGISTRO]} />);

    fireEvent.click(screen.getByTitle("Ver detalhes do mês"));

    expect(screen.getByRole("heading", { name: "Resumo do mês de junho de 2020" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Metadados" })).not.toBeInTheDocument();
  });

  it("a nota é um botão focável (Enter e Espaço nativos)", () => {
    render(<TelaDeHistorico history={[REGISTRO]} />);

    const botao = screen.getByRole("button", { name: /MERCADO CENTRAL/ });
    expect(botao.tagName).toBe("BUTTON");
    botao.focus();
    expect(botao).toHaveFocus();
  });

  it("zera a nota selecionada ao fechar o modal", () => {
    render(<TelaDeHistorico history={[REGISTRO]} />);

    fireEvent.click(screen.getByRole("button", { name: /MERCADO CENTRAL/ }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar resumo" }));
    fireEvent.click(screen.getByTitle("Ver detalhes do mês"));

    expect(screen.getByRole("heading", { name: "Resumo do mês de junho de 2020" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Metadados" })).not.toBeInTheDocument();
  });
});
