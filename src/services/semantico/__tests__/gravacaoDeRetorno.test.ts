import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockEscreverNoFirestore, mockUpdateDoc, mockDoc } = vi.hoisted(() => ({
  mockEscreverNoFirestore: vi.fn(),
  mockUpdateDoc: vi.fn(),
  mockDoc: vi.fn(),
}));

vi.mock("@/services/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: mockEscreverNoFirestore,
}));

vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({ mock: "db" }),
}));

vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  updateDoc: mockUpdateDoc,
}));

import { enriquecerItemDoDicionario } from "../gravacaoDeRetorno";
import type { Item } from "@/types";
import type { EntradaDoDicionarioSemantico } from "../tipos";
import type { ResultadoDaEscritaNoFirestore } from "@/services/foraLinha/escritaNoFirestore";

function fazerItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    name: "LEITE INTEGRAL 1L",
    categoryId: "default",
    qty: 2,
    status: "pending",
    createdAt: 1000,
    semanticVersion: 0,
    authorityVersion: 1,
    ...overrides,
  };
}

function fazerEntrada(
  overrides: Partial<EntradaDoDicionarioSemantico> = {},
): EntradaDoDicionarioSemantico {
  return {
    canonicalFingerprint: "fp-leite-integral-1l",
    canonicalName: "LEITE INTEGRAL 1L",
    displayName: "Leite Integral 1L",
    categoryId: "laticinios",
    categoryLabel: "Laticínios",
    source: "heuristic",
    confidence: { level: "medium", score: 0.6 },
    reviewed: false,
    normalizerVersion: "1.0.0",
    updatedAt: 1000,
    ...overrides,
  };
}

function escritaCom(): {
  mock: unknown;
  payload: Record<string, unknown>;
  caminho: string;
  operacao: string;
  prioridade?: string;
  chaveDeDeduplicacao?: string;
  escritaDireta: () => Promise<void>;
} {
  const chamada = mockEscreverNoFirestore.mock.calls[0][0];
  return {
    mock: chamada,
    payload: chamada.dados as Record<string, unknown>,
    caminho: chamada.caminho,
    operacao: chamada.operacao,
    prioridade: chamada.prioridade,
    chaveDeDeduplicacao: chamada.chaveDeDeduplicacao,
    escritaDireta: chamada.escritaDireta,
  };
}

describe("gravacao de retorno do dicionario", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEscreverNoFirestore.mockResolvedValue({ kind: "direct" } satisfies ResultadoDaEscritaNoFirestore);
    mockUpdateDoc.mockResolvedValue(undefined);
    mockDoc.mockImplementation((...argumentos: unknown[]) => ({ caminho: argumentos.slice(1) }));
  });

  describe("contrato da escrita", () => {
    it("escreve no caminho do item da sala", async () => {
      await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      const { caminho, operacao } = escritaCom();
      expect(caminho).toBe("salas/list-1/items/item-1");
      expect(operacao).toBe("updateDoc");
    });

    it("marca a escrita com prioridade baixa e chave de deduplicacao do item", async () => {
      await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      const { prioridade, chaveDeDeduplicacao } = escritaCom();
      expect(prioridade).toBe("low");
      expect(chaveDeDeduplicacao).toBe("enrich:item-1");
    });

    it("escreve apenas uma vez", async () => {
      await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      expect(mockEscreverNoFirestore).toHaveBeenCalledTimes(1);
    });

    it("envia no payload somente os campos semanticos que mudaram", async () => {
      await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      const { payload } = escritaCom();
      expect(payload.canonicalFingerprint).toBe("fp-leite-integral-1l");
      expect(payload.canonicalName).toBe("LEITE INTEGRAL 1L");
      expect(payload.displayName).toBe("Leite Integral 1L");
      expect(payload.categoryId).toBe("laticinios");
      expect(payload.categoryLabel).toBe("Laticínios");
      expect(payload.confidence).toBe(0.6);
      expect(payload.source).toBe("heuristic");
      expect(payload.reviewed).toBe(false);
      expect(payload.normalizerVersion).toBe("1.0.0");
    });

    it("nunca envia campo financeiro no payload", async () => {
      await enriquecerItemDoDicionario(
        fazerItem({ qty: 2, price: 3.5, totalPrice: 8 }),
        fazerEntrada(),
        "list-1",
      );

      const { payload } = escritaCom();
      expect(payload).not.toHaveProperty("qty");
      expect(payload).not.toHaveProperty("price");
      expect(payload).not.toHaveProperty("totalPrice");
    });

    it("incrementa a versao semantica do item", async () => {
      await enriquecerItemDoDicionario(
        fazerItem({ semanticVersion: undefined }),
        fazerEntrada(),
        "list-1",
      );

      const { payload } = escritaCom();
      expect(payload.semanticVersion).toBe(1);
    });

    it("a escrita direta atualiza o documento do item", async () => {
      await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      const { escritaDireta, payload } = escritaCom();
      await escritaDireta();

      expect(mockDoc).toHaveBeenCalledTimes(1);
      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      expect(mockUpdateDoc.mock.calls[0][1]).toEqual(payload);
    });
  });

  describe("resultado da gravacao", () => {
    it("considera aplicada a escrita direta", async () => {
      mockEscreverNoFirestore.mockResolvedValue({ kind: "direct" } satisfies ResultadoDaEscritaNoFirestore);

      const resultado = await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      expect(resultado.applied).toBe(true);
    });

    it("considera aplicada a escrita enfileirada", async () => {
      mockEscreverNoFirestore.mockResolvedValue({ kind: "queued", id: "w-1" } satisfies ResultadoDaEscritaNoFirestore);

      const resultado = await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      expect(resultado.applied).toBe(true);
    });

    it("nao considera aplicada a escrita com erro", async () => {
      mockEscreverNoFirestore.mockResolvedValue({ kind: "error", error: "sem permissao" } satisfies ResultadoDaEscritaNoFirestore);

      const resultado = await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      expect(resultado.applied).toBe(false);
    });

    it("devolve o motivo da excecao quando a escrita falha", async () => {
      mockEscreverNoFirestore.mockRejectedValue(new Error("rede indisponivel"));

      const resultado = await enriquecerItemDoDicionario(fazerItem(), fazerEntrada(), "list-1");

      expect(resultado.applied).toBe(false);
      expect(resultado.reason).toBe("Error: rede indisponivel");
    });
  });

  describe("recusas do gravador", () => {
    it("nao escreve quando nenhum campo semantico mudou", async () => {
      // `categoryLabel` e gravado pelo pipeline semantico mas nao faz parte do
      // tipo `Item` — a guarda o escreve por `Record<string, unknown>`.
      const item = fazerItem({
        canonicalFingerprint: "fp-leite-integral-1l",
        canonicalName: "LEITE INTEGRAL 1L",
        displayName: "Leite Integral 1L",
        categoryId: "laticinios",
        categoryLabel: "Laticínios",
        confidence: 0.6,
        source: "heuristic",
        reviewed: false,
        normalizerVersion: "1.0.0",
      } as Partial<Item>);

      const resultado = await enriquecerItemDoDicionario(item, fazerEntrada(), "list-1");

      expect(resultado.applied).toBe(false);
      expect(resultado.reason).toBe("no_changes");
      expect(mockEscreverNoFirestore).not.toHaveBeenCalled();
    });

    it("nao escreve quando o item ja foi enriquecido", async () => {
      const resultado = await enriquecerItemDoDicionario(
        fazerItem({ semanticVersion: 2 }),
        fazerEntrada(),
        "list-1",
      );

      expect(resultado.applied).toBe(false);
      expect(resultado.reason).toContain("item already enriched");
      expect(mockEscreverNoFirestore).not.toHaveBeenCalled();
    });

    it("nao escreve quando o item esta resolvido financeiramente", async () => {
      const resultado = await enriquecerItemDoDicionario(
        fazerItem({ qty: 2, price: 3.5, totalPrice: 7 }),
        fazerEntrada(),
        "list-1",
      );

      expect(resultado.applied).toBe(false);
      expect(resultado.reason).toContain("financially resolved");
      expect(mockEscreverNoFirestore).not.toHaveBeenCalled();
    });
  });
});
