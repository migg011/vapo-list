import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, ItemDoHistorico } from "@/tipos";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";

const escrita = vi.hoisted(() => ({
  escreverNoFirestore: vi.fn(async () => ({ kind: "direct" as const })),
  marcarSalaAtiva: vi.fn(),
  registrarDegradacao: vi.fn(),
}));

vi.mock("@/biblioteca/firebase", () => ({ db: {} }));
vi.mock("@/servicos/persistencia/firestore", () => ({
  doc: vi.fn(() => ({})),
  increment: vi.fn((valor: number) => valor),
  serverTimestamp: vi.fn(() => "instante-do-servidor"),
  setDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
}));
vi.mock("@/servicos/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: escrita.escreverNoFirestore,
}));
vi.mock("@/servicos/salas/atividadeDaSala", () => ({
  marcarSalaAtiva: escrita.marcarSalaAtiva,
}));
vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: escrita.registrarDegradacao,
}));

import { trazerItensParaLista } from "../trazerItensParaLista";
import { chaveDoApelido } from "@/servicos/salas/chaveDoApelido";

const CHAVE = "35200627089397000106550010000012341876543210";

function itemDaCompra(alteracoes: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return {
    id: "nfce-chave-L0",
    name: "Arroz branco 5 kg",
    categoryId: "mercearia",
    qty: 2,
    status: "bought",
    price: 5,
    totalPrice: 10,
    ...alteracoes,
  };
}

interface ConfiguracaoCapturada {
  caminho: string;
  operacao: string;
  dados: Record<string, unknown>;
  chaveDeDeduplicacao: string;
}

function ultimaEscrita(): ConfiguracaoCapturada {
  const chamadas = escrita.escreverNoFirestore.mock.calls as unknown as Array<
    [ConfiguracaoCapturada]
  >;
  return chamadas[chamadas.length - 1][0];
}

describe("trazerItensParaLista", () => {
  beforeEach(() => {
    escrita.escreverNoFirestore.mockClear();
    escrita.marcarSalaAtiva.mockClear();
    escrita.registrarDegradacao.mockClear();
  });

  it("cria o item na lista viva com quantidade, preço e status pendente", async () => {
    const compra = itemDaCompra();
    const antes = { ...compra };

    const resultado = await trazerItensParaLista({
      idDaSala: "SALA",
      chaveDaNota: CHAVE,
      itensDaCompra: [compra],
      idsSelecionados: [compra.id],
      itensDaLista: [],
    });

    expect(resultado).toEqual({ trazidos: 1, falhas: 0 });
    const configuracao = ultimaEscrita();
    expect(configuracao.operacao).toBe("setDoc");
    expect(configuracao.caminho).toContain("SALA");
    expect(configuracao.dados).toMatchObject({
      id: `trazer-${CHAVE}-L0`,
      name: "Arroz branco 5 kg",
      categoryId: "mercearia",
      qty: 2,
      price: 5,
      totalPrice: 10,
      status: "pending",
    });
    expect(configuracao.chaveDeDeduplicacao).toBe(`item:trazer:${CHAVE}:0`);
    expect(escrita.marcarSalaAtiva).toHaveBeenCalledWith("SALA");
    expect(compra).toEqual(antes);
  });

  it("usa o nome planejado do apelido e infere a categoria pelo nome final", async () => {
    const chaveFiscal = chaveDoApelido("BISC CHOC 180G");
    expect(chaveFiscal).not.toBeNull();
    const apelidos: MapaDeApelidos = {
      [chaveFiscal as string]: {
        chaveFiscal: chaveFiscal as string,
        rotuloFiscal: "BISC CHOC 180G",
        nomePlanejado: "Leite",
        confirmadoEm: 1,
        origem: "manual",
      },
    };

    const resultado = await trazerItensParaLista({
      idDaSala: "SALA",
      chaveDaNota: CHAVE,
      itensDaCompra: [itemDaCompra({ name: "BISC CHOC 180G", categoryId: "outros" })],
      idsSelecionados: ["nfce-chave-L0"],
      itensDaLista: [],
      apelidos,
    });

    expect(resultado.trazidos).toBe(1);
    expect(ultimaEscrita().dados).toMatchObject({
      name: "Leite",
      categoryId: "laticinios",
    });
  });

  it("soma a quantidade quando o produto já está na lista, preservando o preço do usuário", async () => {
    const existente: Item = {
      id: "item-existente",
      name: "Arroz branco 5 kg",
      categoryId: "mercearia",
      qty: 1,
      status: "pending",
      createdAt: 1,
      price: 8,
      authorityVersion: 0,
    };

    const resultado = await trazerItensParaLista({
      idDaSala: "SALA",
      chaveDaNota: CHAVE,
      itensDaCompra: [itemDaCompra()],
      idsSelecionados: ["nfce-chave-L0"],
      itensDaLista: [existente],
    });

    expect(resultado).toEqual({ trazidos: 1, falhas: 0 });
    const configuracao = ultimaEscrita();
    expect(configuracao.operacao).toBe("updateDoc");
    expect(configuracao.dados).toMatchObject({
      qty: 2,
      price: 8,
      status: "pending",
      authorityVersion: 1,
    });
  });

  it("ignora itens não selecionados", async () => {
    const resultado = await trazerItensParaLista({
      idDaSala: "SALA",
      chaveDaNota: CHAVE,
      itensDaCompra: [itemDaCompra()],
      idsSelecionados: [],
      itensDaLista: [],
    });

    expect(resultado).toEqual({ trazidos: 0, falhas: 0 });
    expect(escrita.escreverNoFirestore).not.toHaveBeenCalled();
  });

  it("conta a falha de um item inválido sem impedir os demais", async () => {
    const resultado = await trazerItensParaLista({
      idDaSala: "SALA",
      chaveDaNota: CHAVE,
      itensDaCompra: [
        itemDaCompra({ id: "invalido", name: "   " }),
        itemDaCompra({ id: "nfce-chave-L1", name: "Leite integral 1 l" }),
      ],
      idsSelecionados: ["invalido", "nfce-chave-L1"],
      itensDaLista: [],
    });

    expect(resultado).toEqual({ trazidos: 1, falhas: 1 });
    expect(escrita.registrarDegradacao).toHaveBeenCalledTimes(1);
    expect(escrita.escreverNoFirestore).toHaveBeenCalledTimes(1);
  });
});
