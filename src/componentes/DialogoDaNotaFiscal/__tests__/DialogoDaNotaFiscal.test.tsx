import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DialogoDaNotaFiscal } from "../DialogoDaNotaFiscal";
import type { ItemDoHistorico, NotaFiscalDoHistorico } from "@/tipos";

const mockShowToast = vi.hoisted(() => vi.fn());
const mockEscreverNaAreaDeTransferencia = vi.hoisted(() => vi.fn());

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: mockShowToast }),
}));

const CHAVE_PAULISTA = "35200627089397000106550010000012341876543210";
const CHAVE_INVALIDA = "chave-antiga-sem-layout";

const ITENS: ItemDoHistorico[] = [
  {
    id: `nfce-${CHAVE_PAULISTA}-L0`,
    name: "Leite integral 1 l",
    categoryId: "laticinios",
    qty: 2,
    status: "bought",
    totalPrice: 12.5,
  },
  {
    id: `nfce-${CHAVE_PAULISTA}-L1`,
    name: "Café torrado 500 g",
    categoryId: "mercearia",
    qty: 1,
    status: "bought",
    totalPrice: 18,
  },
];

const NOTA: NotaFiscalDoHistorico = {
  chaveDeAcesso: CHAVE_PAULISTA,
  quantidadeDeItens: 2,
  total: 30.5,
  nomeDaLoja: "MERCADO CENTRAL EIRELI",
  dataDeEmissao: "2020-06-02",
  cnpj: "27089397000106",
  uf: "SP",
};

function renderizar(nota: NotaFiscalDoHistorico, itensDaNota: ItemDoHistorico[] = ITENS) {
  return render(
    <DialogoDaNotaFiscal
      open
      onOpenChange={() => undefined}
      nomeDoMes="junho de 2020"
      nota={nota}
      itensDaNota={itensDaNota}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEscreverNaAreaDeTransferencia.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: mockEscreverNaAreaDeTransferencia },
    configurable: true,
  });
});

describe("DialogoDaNotaFiscal", () => {
  it("abre na aba de metadados com CNPJ, UF, data e total", () => {
    renderizar(NOTA);

    expect(screen.getByRole("tab", { name: "Metadados" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("27.089.397/0001-06")).toHaveAttribute("title", "27089397000106");
    expect(screen.getByText("SP")).toBeInTheDocument();
    expect(screen.getByText("02/06/2020")).toBeInTheDocument();
    expect(screen.getByText("MERCADO CENTRAL EIRELI")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 30,50").length).toBeGreaterThan(0);
  });

  it("mostra os itens fiscais na aba de itens", () => {
    renderizar(NOTA);

    fireEvent.click(screen.getByRole("tab", { name: "Itens da nota · 2" }));

    expect(screen.getByText("Leite integral 1 l")).toBeInTheDocument();
    expect(screen.getByText("Café torrado 500 g")).toBeInTheDocument();
    expect(screen.getByText("R$ 12,50")).toBeInTheDocument();
  });

  it("cai para o mês da chave quando a nota antiga não guardou o dia", () => {
    renderizar({
      chaveDeAcesso: CHAVE_PAULISTA,
      quantidadeDeItens: 1,
      total: 12.5,
    });

    expect(screen.getByText("06/2020")).toBeInTheDocument();
    expect(screen.queryByText("MERCADO CENTRAL EIRELI")).not.toBeInTheDocument();
  });

  it("abre o portal da SEFAZ com a chave da nota", () => {
    renderizar(NOTA);

    expect(screen.getByRole("link", { name: /Consultar na SEFAZ/ })).toHaveAttribute(
      "href",
      `https://www.nfce.fazenda.sp.gov.br/consulta?q=${CHAVE_PAULISTA}`,
    );
  });

  it("copia a chave e confirma com um aviso", async () => {
    renderizar(NOTA);

    fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    await waitFor(() => {
      expect(mockEscreverNaAreaDeTransferencia).toHaveBeenCalledWith(CHAVE_PAULISTA);
      expect(mockShowToast).toHaveBeenCalledWith("Chave copiada", "sucesso", 2000);
    });
  });

  it("degrada com honestidade quando a chave antiga não segue o layout", () => {
    renderizar({ chaveDeAcesso: CHAVE_INVALIDA, quantidadeDeItens: 0, total: 10 }, []);

    expect(screen.getByText(/Não foi possível ler o CNPJ e a UF/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Consultar na SEFAZ/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Itens da nota · 0" }));

    expect(screen.getByText(/Os itens fiscais desta nota não foram guardados/)).toBeInTheDocument();
  });

  it("prefere os itens fiscais guardados na nota à derivação por prefixo", () => {
    renderizar(
      {
        ...NOTA,
        itens: [
          {
            id: "fiscal-1",
            name: "ARROZ TIPO 1 5KG",
            categoryId: "mercearia",
            qty: 1,
            status: "bought",
            price: 20,
            totalPrice: 20,
          },
        ],
      },
      ITENS,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Itens da nota · 1" }));

    expect(screen.getByText("ARROZ TIPO 1 5KG")).toBeInTheDocument();
    expect(screen.queryByText("Leite integral 1 l")).not.toBeInTheDocument();
  });

  it("não renderiza nada sem nota selecionada", () => {
    const { container } = render(
      <DialogoDaNotaFiscal
        open
        onOpenChange={() => undefined}
        nomeDoMes="junho de 2020"
        nota={null}
        itensDaNota={[]}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
