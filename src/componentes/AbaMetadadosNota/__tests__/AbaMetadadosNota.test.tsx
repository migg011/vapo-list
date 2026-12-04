import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NotaFiscalDoHistorico } from "@/tipos";
import { AbaMetadadosNota } from "../AbaMetadadosNota";

const mockShowToast = vi.hoisted(() => vi.fn());
const mockEscreverNaAreaDeTransferencia = vi.hoisted(() => vi.fn());

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: mockShowToast }),
}));

const CHAVE_PAULISTA = "35200627089397000106550010000012341876543210";
const CHAVE_INVALIDA = "chave-antiga-sem-layout";

function nota(overrides: Partial<NotaFiscalDoHistorico> = {}): NotaFiscalDoHistorico {
  return {
    chaveDeAcesso: CHAVE_PAULISTA,
    quantidadeDeItens: 2,
    total: 30.5,
    nomeDaLoja: "MERCADO CENTRAL EIRELI",
    dataDeEmissao: "2020-06-02",
    cnpj: "27089397000106",
    uf: "SP",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEscreverNaAreaDeTransferencia.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: mockEscreverNaAreaDeTransferencia },
    configurable: true,
  });
});

describe("AbaMetadadosNota", () => {
  it("renderiza os metadados fiscais da nota", () => {
    render(<AbaMetadadosNota nota={nota()} />);

    expect(screen.getByText("Loja")).toBeInTheDocument();
    expect(screen.getByText("MERCADO CENTRAL EIRELI")).toBeInTheDocument();
    expect(screen.getByText("CNPJ")).toBeInTheDocument();
    expect(screen.getByText("Local")).toBeInTheDocument();
    expect(screen.getByText("Data da compra")).toBeInTheDocument();
    expect(screen.getByText("02/06/2020")).toBeInTheDocument();
    expect(screen.getByText("Total da nota")).toBeInTheDocument();
    expect(screen.getByText("R$ 30,50")).toBeInTheDocument();
    expect(screen.getByText("Itens")).toBeInTheDocument();
    expect(screen.getByText("Chave de acesso")).toBeInTheDocument();
  });

  it("mostra o CNPJ com a máscara brasileira e os dígitos crus no title", () => {
    render(<AbaMetadadosNota nota={nota()} />);

    expect(screen.getByText("27.089.397/0001-06")).toHaveAttribute("title", "27089397000106");
  });

  it("mostra a cidade junto da UF quando o parser a trouxe", () => {
    render(<AbaMetadadosNota nota={nota()} cidade="São Paulo" />);

    expect(screen.getByText("São Paulo / SP")).toBeInTheDocument();
  });

  it("mostra só a UF quando não há cidade", () => {
    render(<AbaMetadadosNota nota={nota()} />);

    expect(screen.getByText("SP")).toBeInTheDocument();
  });

  it("copia a chave e confirma com um aviso", async () => {
    render(<AbaMetadadosNota nota={nota()} />);

    fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    await waitFor(() => {
      expect(mockEscreverNaAreaDeTransferencia).toHaveBeenCalledWith(CHAVE_PAULISTA);
      expect(mockShowToast).toHaveBeenCalledWith("Chave copiada", "sucesso", 2000);
    });
  });

  it("abre o portal da SEFAZ de São Paulo com a chave da nota", () => {
    render(<AbaMetadadosNota nota={nota()} />);

    expect(screen.getByRole("link", { name: /Consultar na SEFAZ/ })).toHaveAttribute(
      "href",
      `https://www.nfce.fazenda.sp.gov.br/consulta?q=${CHAVE_PAULISTA}`,
    );
  });

  it("não inventa link da SEFAZ para unidade federativa sem portal mapeado", () => {
    render(<AbaMetadadosNota nota={nota({ uf: "RN" })} />);

    expect(screen.getByText("RN")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Consultar na SEFAZ/ })).not.toBeInTheDocument();
  });

  it("degrada com honestidade quando a chave antiga não segue o layout", () => {
    render(<AbaMetadadosNota nota={nota({ chaveDeAcesso: CHAVE_INVALIDA, cnpj: undefined, uf: undefined, nomeDaLoja: undefined, dataDeEmissao: undefined })} />);

    expect(screen.getByText(/Não foi possível ler o CNPJ e a UF/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Consultar na SEFAZ/ })).not.toBeInTheDocument();
  });

  it("cai para o mês da chave quando a nota não guardou o dia", () => {
    render(<AbaMetadadosNota nota={nota({ dataDeEmissao: undefined })} />);

    expect(screen.getByText("06/2020")).toBeInTheDocument();
  });
});
