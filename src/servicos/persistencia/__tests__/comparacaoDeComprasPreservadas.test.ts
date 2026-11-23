import { afterEach, describe, expect, it, vi } from "vitest";
import { obterFirestore } from "@/biblioteca/firebase";
import { compararPlanejadoComComprado } from "@/servicos/analises/compararPlanejadoComComprado";
import { copiarLista, prepararNotaPendente, type NotaPendente } from "@/servicos/nfce/comprasPreservadas";
import { montarHistoricoComNota } from "@/servicos/nfce/historicoDaNota";
import { gerarPrefixoDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import { converterItensDaNfce } from "@/servicos/nfce/converterItensDaNfce";
import type { ProdutoDaNfce } from "@/servicos/nfce/tipos";
import type { Item, RegistroDoHistorico } from "@/tipos";
import { caminhoDoHistorico } from "../caminhos";
import { documentoParaODominio, payloadParaODocumento } from "../traducao";

vi.mock("@/servicos/semantico/bandeirasDeFuncionalidade", () => ({ funcionalidadeEstaAtiva: () => false }));
vi.mock("@/biblioteca/firebase", () => ({ obterFirestore: vi.fn(), db: {} }));

afterEach(() => {
  expect(obterFirestore).not.toHaveBeenCalled();
});

// A regressão publicada usa marcas e valores fictícios para não expor compras reais.
const CENARIOS_FICTICIOS = [
  [
    "LEITE EM PO MARCA ALFA 380G", "ARROZ BRANCO MARCA BETA 1KG",
    "ARROZ INTEGRAL MARCA GAMA 1KG", "LEITE INTEGRAL MARCA DELTA 1L",
    "BISCOITO SABOR LEITE MARCA EPSILON 300G", "OVOS BRANCOS MARCA ZETA 30UN",
    "QUEIJO MARCA DELTA 500G", "SABAO MARCA BETA NEUTRO 200G",
    "DETERGENTE MARCA BETA NEUTRO 500ML", "DESCOLORANTE MARCA GAMA CAMOMILA 50G",
    "SARDINHA MARCA ETA OLEO 125G", "REFRESCO MARCA TETA MORANGO 20G",
    "LEITE CONDENSADO MARCA IOTA 395G", "LEITE DE COCO MARCA CAPA 200ML",
    "AGUA SANITARIA MARCA LAMBDA 1L", "AGUA MINERAL MARCA LAMBDA 500ML",
  ],
  [
    "CHA HORTELA MARCA SIGMA 10G", "CHA BOLDO MARCA TAU 20G",
    "CHA CAMOMILA MARCA UPSILON 15G", "BALA MENTA MARCA OMEGA 50G",
  ],
].map((nomes, indice) => ({
  descricao: `cenário fictício ${indice + 1}`,
  itens: nomes.map((nome, posicao) => {
    const quantidade = posicao % 3 + 1;
    const preco = (posicao + 1) * 1.25;
    return { name: nome, qty: quantidade, price: preco, totalPrice: preco * quantidade };
  }),
}));

const PLANEJADOS: Item[] = ["Arroz", "Leite", "Bala Menta", "Cha", "Lanterna Planejada"]
  .map((nome) => Object.freeze({ id: nome, name: nome, qty: 2, price: 9, categoryId: "mercearia", status: "pending" as const, createdAt: 1 }));

async function prepararNota(produtos: ProdutoDaNfce[], indice: number): Promise<NotaPendente> {
  return prepararNotaPendente({
    kind: "success",
    accessKey: `13${String(indice + 1).repeat(42)}`,
    items: await converterItensDaNfce(produtos),
  }, copiarLista(PLANEJADOS));
}

function compararNota(nota: NotaPendente) {
  return compararPlanejadoComComprado({ planejados: nota.listaUtilizada ?? [], comprados: nota.itens });
}

function simularReleitura(registro: RegistroDoHistorico): RegistroDoHistorico {
  const caminho = caminhoDoHistorico("TESTE-COMPRA", registro.id);
  const documento = payloadParaODocumento(caminho, { ...registro });
  const serializado: Record<string, unknown> = JSON.parse(JSON.stringify(documento));
  return documentoParaODominio(caminho, serializado) as unknown as RegistroDoHistorico;
}

describe("comparação e preservação de compras com dados fictícios", () => {
  it.each(CENARIOS_FICTICIOS.map((nota, indice) => ({ ...nota, indice })))(
    "mantém apenas sugestões do tipo de produto na $descricao", async ({ itens, indice }) => {
      const antes = JSON.stringify({ planejados: PLANEJADOS, itens });
      const nota = await prepararNota(itens, indice);
      const antesDaComparacao = JSON.stringify(nota);
      const resultado = compararNota(nota);
      expect(nota.itens).toHaveLength(indice === 0 ? 16 : 4);
      const sugeridos = resultado.linhas.filter((linha) => linha.situacao === "conferir");
      expect(sugeridos).toHaveLength(4);
      expect(resultado.semCompraIdentificada).toHaveLength(5);
      if (indice === 0) {
        expect(sugeridos.map((linha) => linha.comprado.name)).toEqual([
          "Leite Em Po Marca Alfa 380 g", "Arroz Branco Marca Beta 1 kg",
          "Arroz Integral Marca Gama 1 kg", "Leite Integral Marca Delta 1 l",
        ]);
        expect(sugeridos.flatMap((linha) => linha.planejados.map((item) => item.name)))
          .toEqual(["Leite", "Arroz", "Arroz", "Leite"]);
      } else {
        expect(sugeridos.flatMap((linha) => linha.planejados.map((item) => item.name)))
          .toEqual(["Cha", "Cha", "Cha", "Bala Menta"]);
      }
      expect(JSON.stringify({ planejados: PLANEJADOS, itens })).toBe(antes);
      expect(JSON.stringify(nota)).toBe(antesDaComparacao);
      for (const [posicao, produto] of nota.itens.entries()) {
        expect(produto.qty).toBeCloseTo(itens[posicao].qty, 3);
        expect(produto.totalPrice).toBeCloseTo(itens[posicao].totalPrice, 2);
      }
    });

  it("recusa marcas, sabores, ingredientes e palavras genéricas dos dois cenários", async () => {
    const planejados = ["Marca Alfa", "Camomila", "Neutro", "Integral", "Branco", "Morango", "Coco", "Marca Delta"]
      .map((nome) => ({ ...PLANEJADOS[0], name: nome }));
    for (const [indice, amostra] of CENARIOS_FICTICIOS.entries()) {
      const nota = await prepararNota(amostra.itens, indice);
      const resultado = compararPlanejadoComComprado({ planejados, comprados: nota.itens });
      expect(resultado.linhas.every((linha) => linha.situacao === "semCorrespondencia")).toBe(true);
      expect(resultado.linhas.every((linha) => linha.planejados.length === 0)).toBe(true);
    }
  });

  it("preserva as duas comparações e a lista original após salvar juntas no mês e reler os documentos", async () => {
    const notas = await Promise.all(CENARIOS_FICTICIOS.map((nota, indice) => prepararNota(nota.itens, indice)));
    const original = JSON.stringify(PLANEJADOS);
    const comparacoes = notas.map(compararNota);
    const dadosDoMes = { chaveDoMes: "2026-10", categorias: [] };
    const primeiro = montarHistoricoComNota({ ...dadosDoMes, nota: notas[0] });
    const segundo = montarHistoricoComNota({ ...dadosDoMes, anterior: primeiro, nota: notas[1] });
    const relido = simularReleitura(segundo);
    expect(relido.id).toBe("2026-10");
    expect(relido.items).toHaveLength(20);
    expect(relido.notasFiscais).toHaveLength(2);
    expect(primeiro.items).toHaveLength(16);
    for (const [indice, nota] of (relido.notasFiscais ?? []).entries()) {
      const prefixo = gerarPrefixoDeItemDaNfce(nota.chaveDeAcesso);
      expect(compararPlanejadoComComprado({
        planejados: nota.listaUtilizada ?? [],
        comprados: relido.items.filter((item) => item.id.startsWith(prefixo)),
      })).toEqual(comparacoes[indice]);
    }
    expect(relido.listaUtilizada).toEqual(copiarLista(PLANEJADOS).itens);
    expect(JSON.stringify(PLANEJADOS)).toBe(original);
    expect(relido.totalSpent).toBe(segundo.totalSpent);
  });
});
