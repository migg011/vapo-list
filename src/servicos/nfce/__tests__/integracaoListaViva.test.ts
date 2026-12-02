import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Categoria, Item, ItemDoHistorico, RegistroDoHistorico } from "@/tipos";
import { gerarIdDeItemDaNfce } from "../identidadeDoItem";

/**
 * Prova a invariante do E0-4: importar uma nota fiscal escreve SOMENTE no
 * histórico do mês. A lista viva (`salas/{sala}/items`) não é tocada — nem
 * lida, nem escrita — porque a ingestão real passa por
 * `persistencia/comprasPreservadas.salvarNotaNoHistorico`.
 */

const estado = vi.hoisted(() => ({
  documentos: new Map<string, Record<string, unknown>>(),
  escritas: [] as string[],
}));

vi.mock("@/biblioteca/firebase", () => ({ db: { bancoDeTeste: true } }));

vi.mock("@/utilitarios/formatacao/mes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utilitarios/formatacao/mes")>()),
  ehMesFuturo: () => false,
  obterMesesParaFechamento: () => [],
}));

vi.mock("@/servicos/persistencia/firestore", () => ({
  doc: (_banco: unknown, ...segmentos: string[]) => ({
    path: segmentos.join("/"),
    id: segmentos.join("/"),
  }),
  runTransaction: async (
    _banco: unknown,
    acao: (transacao: unknown) => Promise<unknown>,
  ) => {
    const transacao = {
      get: async (referencia: { path: string; id: string }) => ({
        ref: { path: referencia.path },
        id: referencia.id,
        exists: () => estado.documentos.has(referencia.path),
        data: () => estado.documentos.get(referencia.path),
      }),
      set: (referencia: { path: string }, dados: Record<string, unknown>) => {
        estado.escritas.push(referencia.path);
        estado.documentos.set(referencia.path, dados);
      },
      update: (referencia: { path: string }, dados: Record<string, unknown>) => {
        estado.escritas.push(referencia.path);
        estado.documentos.set(referencia.path, {
          ...(estado.documentos.get(referencia.path) ?? {}),
          ...dados,
        });
      },
    };
    return acao(transacao);
  },
}));

const { salvarNotaNoHistorico } = await import("@/servicos/persistencia/comprasPreservadas");
const { dadosDoDocumento } = await import("@/servicos/persistencia/leitura");

const ID_DA_SALA = "TESTE-LISTA-VIVA";
const CHAVE_DE_ACESSO = `35${"1".repeat(42)}`;
const CATEGORIAS: Categoria[] = [{ id: "mercearia", name: "Mercearia", color: "blue" }];

function itensDaListaViva(): Item[] {
  return [
    { id: "item-1", name: "arroz", qty: 1, price: 20, totalPrice: 20, categoryId: "mercearia", status: "pending", createdAt: 1 },
    { id: "item-2", name: "feijao", qty: 1, price: 8, totalPrice: 8, categoryId: "mercearia", status: "pending", createdAt: 2 },
  ];
}

function semearListaViva(itens: Item[]): void {
  for (const item of itens) {
    estado.documentos.set(`salas/${ID_DA_SALA}/items/${item.id}`, { ...item });
  }
}

function lerListaViva(itens: Item[]): Record<string, unknown>[] {
  return itens.map((item) => estado.documentos.get(`salas/${ID_DA_SALA}/items/${item.id}`) ?? {});
}

function montarNota(): {
  chaveDeAcesso: string;
  total: number;
  itens: ItemDoHistorico[];
} {
  const item: ItemDoHistorico = {
    id: gerarIdDeItemDaNfce(CHAVE_DE_ACESSO, 0),
    name: "ARROZ TIPO 1 5KG",
    qty: 1,
    price: 22,
    totalPrice: 22,
    categoryId: "mercearia",
    status: "bought",
  };
  return { chaveDeAcesso: CHAVE_DE_ACESSO, total: 22, itens: [item] };
}

beforeEach(() => {
  estado.documentos.clear();
  estado.escritas.length = 0;
});

describe("Importação de NFC-e não mexe na lista viva", () => {
  it("salva a nota apenas no histórico e deixa a lista viva idêntica", async () => {
    const listaAntes = itensDaListaViva();
    semearListaViva(listaAntes);

    const resultado = await salvarNotaNoHistorico({
      idDaSala: ID_DA_SALA,
      chaveDoMes: "2026-01",
      nota: montarNota(),
      categorias: CATEGORIAS,
      historico: [],
    });

    expect(resultado).toEqual({ tipo: "salva" });
    expect(lerListaViva(listaAntes)).toEqual(listaAntes);
    expect(estado.escritas.some((caminho) => caminho.includes("/items/"))).toBe(false);
    expect(estado.escritas).toEqual([
      `salas/${ID_DA_SALA}/historico/2026-01`,
    ]);
  });

  it("grava itens e metadados da nota no histórico do mês, não na lista viva", async () => {
    const listaAntes = itensDaListaViva();
    semearListaViva(listaAntes);

    await salvarNotaNoHistorico({
      idDaSala: ID_DA_SALA,
      chaveDoMes: "2026-01",
      nota: montarNota(),
      categorias: CATEGORIAS,
      historico: [],
    });

    const caminhoDoMes = `salas/${ID_DA_SALA}/historico/2026-01`;
    const dadosDoMes = estado.documentos.get(caminhoDoMes);
    expect(dadosDoMes).toBeDefined();

    const registro = dadosDoDocumento<RegistroDoHistorico>(
      {
        ref: { path: caminhoDoMes },
        data: () => dadosDoMes,
      } as never,
      caminhoDoMes,
    );

    expect(registro.notasFiscais).toHaveLength(1);
    expect(registro.notasFiscais?.[0]).toMatchObject({
      chaveDeAcesso: CHAVE_DE_ACESSO,
      quantidadeDeItens: 1,
      total: 22,
    });
    expect(registro.items.map((item) => item.name)).toEqual(["ARROZ TIPO 1 5KG"]);
    expect(lerListaViva(listaAntes)).toEqual(listaAntes);
  });
});
