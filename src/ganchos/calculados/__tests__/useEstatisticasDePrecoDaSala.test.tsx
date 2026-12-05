import { beforeEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { gerarIdDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import type { RegistroDoHistorico } from "@/tipos";
import {
  chaveDoCacheDePreco,
  salvarNoCache,
  versaoDoHistorico,
} from "@/servicos/analises/cacheDePrecos";
import { montarEstimativaDaLista } from "@/servicos/analises/estimativaDaLista";
import { useEstatisticasDePrecoDaSala } from "../useEstatisticasDePrecoDaSala";

const CHAVE = `35${"1".repeat(42)}`;

function registro(): RegistroDoHistorico {
  return {
    id: "2026-06",
    monthName: "junho de 2026",
    finalizedAt: 1,
    totalSpent: 0,
    totalProjected: 0,
    itemsCount: 2,
    items: [
      {
        id: gerarIdDeItemDaNfce(CHAVE, 0),
        name: "ARROZ TIPO 1 5KG",
        categoryId: "mercearia",
        qty: 1,
        status: "bought",
        price: 20,
      },
      {
        id: gerarIdDeItemDaNfce(CHAVE, 1),
        name: "ARROZ TIPO 1 5KG",
        categoryId: "mercearia",
        qty: 1,
        status: "bought",
        price: 22,
      },
    ],
    categoryTotals: {},
    notasFiscais: [
      {
        chaveDeAcesso: CHAVE,
        quantidadeDeItens: 2,
        total: 42,
        nomeDaLoja: "Mercado A",
        dataDeEmissao: "2026-06-10",
        cnpj: "11111111111111",
      },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("useEstatisticasDePrecoDaSala", () => {
  it("calcula a estatística por produto a partir do histórico", () => {
    const { result } = renderHook(() =>
      useEstatisticasDePrecoDaSala({
        idDaSala: "SALA-1",
        historico: [registro()],
        hoje: "2026-06-30",
        normalizarUnidade: true,
      }),
    );

    const chaveExata = gerarFingerprintComoTexto("ARROZ TIPO 1 5KG");
    // 20/5kg = 4 e 22/5kg = 4,4 → mediana 4,2
    expect(result.current.estatisticas.get(chaveExata)).toMatchObject({
      mediana: 4.2,
      contagem: 2,
      unidadeNormalizada: "kg",
    });
    // A chave tolerante existe como fallback e NUNCA normaliza por unidade:
    // o planejado "Arroz" (1 unidade) usaria um preço por quilo inventado.
    const tolerante = result.current.estatisticas.get("tipo:arroz");
    expect(tolerante).toMatchObject({ mediana: 21, contagem: 2 });
    expect(tolerante).not.toHaveProperty("unidadeNormalizada");
    expect(result.current.estatisticas.get("produto:arroz tipo")).toMatchObject({
      mediana: 21,
      contagem: 2,
    });
  });

  it("estima todos os itens mesmo quando o cupom abrevia o produto", () => {
    const chave = `35${"2".repeat(42)}`;
    const fiscais = [
      "TOM SALADA KG",
      "AZ OLIVA EXTRA VIRGEM",
      "BIC SODIO 100G",
      "CR LEITE ELEGE LEVIS",
      "EMP FRANGO 1KG",
      "FILÉ DE TAMBARQUI KG",
      "CR DENT COLGATE",
      "SAB AVEIA DAVENE MEL PURO 90G",
      "FEIJ PTO KICALDO 1KG",
      "CERV LN HEINEKEN 330ML",
      "IOG ITAMBE MILK 170G NAT",
      "MANTG ITAMBE TAB 200G C/SAL",
      "TORR BAUDUCCO 160G",
      "MAION HELLMANNS 500G",
      "SARD COQUEIRO 125G OLEO",
      "HID NIVEA 200ML",
      "BEB LACTEA ISIS 900G AMEIXA",
      "INSET AER RAID 420ML",
      "ACHOC LIQ PIRAKIDS 200ML",
      "CARNE BOV KG COXAO MOLE",
      "LAVA ROUPAS LIQ UAU ACTIVE 5L",
    ];
    const historico: RegistroDoHistorico[] = [{
      ...registro(),
      notasFiscais: [{
        chaveDeAcesso: chave,
        quantidadeDeItens: fiscais.length,
        total: 60,
        dataDeEmissao: "2026-06-10",
        cnpj: "11111111111111",
        itens: fiscais.map((name, indice) => ({
          id: gerarIdDeItemDaNfce(chave, indice),
          name,
          categoryId: "outros",
          qty: 1,
          status: "bought" as const,
          price: 10,
        })),
      }],
    }];

    const { result } = renderHook(() =>
      useEstatisticasDePrecoDaSala({ idDaSala: "SALA-1", historico, hoje: "2026-06-30" }),
    );
    const planejados = ["Tomate", "Azeite", "Bicarbonato", "Creme de leite", "Empanado", "Tambaqui",
      "Creme dental", "Sabonete", "Feijão", "Cerveja", "Iogurte", "Manteiga", "Torrada",
      "Maionese", "Sardinha", "Hidratante", "Bebida láctea", "Inseticida",
      "Achocolatado líquido", "Carne bovina", "Lava roupas"]
      .map((name, indice) => ({
        id: `planejado-${indice}`,
        name,
        categoryId: "outros",
        qty: 1,
        status: "pending" as const,
        createdAt: 0,
      }));

    const estimativa = montarEstimativaDaLista({
      itens: planejados,
      apelidos: {},
      estatisticas: result.current.estatisticas,
    });

    expect(estimativa.itensSemEstimativa).toBe(0);
    expect(estimativa.itens).toHaveLength(planejados.length);
  });

  it("devolve mapa vazio sem sala", () => {
    const { result } = renderHook(() =>
      useEstatisticasDePrecoDaSala({ idDaSala: null, historico: [registro()] }),
    );

    expect(result.current.estatisticas.size).toBe(0);
  });

  it("devolve mapa vazio sem histórico", () => {
    const { result } = renderHook(() =>
      useEstatisticasDePrecoDaSala({ idDaSala: "SALA-1", historico: [] }),
    );

    expect(result.current.estatisticas.size).toBe(0);
  });

  it("usa o cache quando a versão do histórico bate", () => {
    const historico = [registro()];

    const { result: base } = renderHook(() =>
      useEstatisticasDePrecoDaSala({ idDaSala: "SALA-1", historico, hoje: "2026-06-30" }),
    );
    const chaveDoProduto = [...base.current.estatisticas.keys()][0];
    expect(chaveDoProduto).toBeDefined();

    const versao = versaoDoHistorico(historico);
    const chaveDoCache = chaveDoCacheDePreco({
      idDaSala: "SALA-1",
      produtoChave: chaveDoProduto,
      escopo: "todasLojas",
      versao,
    });
    salvarNoCache({
      chave: chaveDoCache,
      estatistica: {
        mediana: 99,
        faixa: { min: 99, max: 99 },
        contagem: 7,
        dataMaisRecente: "2026-01-01",
        escopoUsado: "todasLojas",
      },
      geradoEm: Date.now(),
      observacoesCount: 7,
    });

    const { result } = renderHook(() =>
      useEstatisticasDePrecoDaSala({ idDaSala: "SALA-1", historico, hoje: "2026-06-30" }),
    );

    expect(result.current.estatisticas.get(chaveDoProduto)?.mediana).toBe(99);
  });
});
