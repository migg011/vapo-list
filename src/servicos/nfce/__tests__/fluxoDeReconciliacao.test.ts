import { describe, it, expect, vi, beforeEach } from "vitest";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";

/* ────────────────────────── Mocks ────────────────────────── */

// A escrita real devolve uma união discriminada (`{ kind }`). O mock
// precisa devolver o MESMO formato: com `undefined`, o `result.kind` do
// código real estourava TypeError dentro do Promise.allSettled — o erro
// era engolido e `marcarSalaAtiva` nunca rodava, mascarando o fluxo
// (pendência do AGENTS §11, auditoria de 20/10).
const mockWriteThrough = vi.hoisted(() => vi.fn().mockResolvedValue({ kind: "direct" }));
const mockTouchRoom = vi.hoisted(() => vi.fn());
const mockWriteBatch = vi.hoisted(() => vi.fn(() => ({
  set: vi.fn(),
  commit: vi.fn().mockResolvedValue(undefined),
})));
const mockDoc = vi.hoisted(() => vi.fn((...argumentos: unknown[]) => ({ _path: argumentos })));

vi.mock("@/servicos/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: mockWriteThrough,
}));

vi.mock("@/biblioteca/firebase", () => ({
  db: "db-mock",
}));

vi.mock("@/biblioteca/utilitariosDoFirebase", () => ({
  marcarSalaAtiva: mockTouchRoom,
}));

vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "server-ts"),
  writeBatch: mockWriteBatch,
}));

/* ────────────────────────── Auxiliares ──────────────────────── */

import { reconciliarListaComNfce, adicionarItensDeImpulso } from "../reconciliarListaComNfce";
import type { ItemAnalisado } from "@/biblioteca/analisarListaDeCompras";
import type { Item } from "@/tipos";

function makeParsedItem(overrides: Partial<ItemAnalisado> = {}): ItemAnalisado {
  return {
    name: "Leite Integral 1L",
    qty: 1,
    categoryId: "laticinios",
    price: 5.49,
    totalPrice: 5.49,
    rawName: "LEITE INTEGRAL 1L",
    ...overrides,
  };
}

let itemCounter = 0;
function makeListItem(overrides: Partial<Item> = {}): Item {
  itemCounter++;
  return {
    id: `item-${itemCounter}`,
    name: "Leite Integral 1L",
    categoryId: "laticinios",
    qty: 1,
    status: "pending",
    createdAt: Date.now(),
    price: undefined,
    totalPrice: undefined,
    ...overrides,
  };
}

/* ────────────────────────── Testes ────────────────────────── */

describe("reconciliarListaComNfce — fluxo de reconciliação", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    itemCounter = 0;
  });

  describe("Camada 1 — casamento por fingerprint", () => {
    it("match por fingerprint exato", async () => {
      const name = "Arroz Branco 5kg";
      const fp = gerarFingerprintComoTexto(name);

      const nfceItems = [makeParsedItem({ name })];
      const listItems = [makeListItem({ name, canonicalFingerprint: fp })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(0);
      expect(mockWriteThrough).toHaveBeenCalledTimes(1);
      expect(mockTouchRoom).toHaveBeenCalledTimes(1);
    });

    it("fingerprint mismatch cai para prox layer mesmo sem match", async () => {
      const nfceItem = makeParsedItem({ name: "Leite Integral 1L" });
      const listItem = makeListItem({
        name: "Requeijao Cremoso 200g",
        canonicalFingerprint: "v1__requeijao__cremoso__200g",
      });

      const result = await reconciliarListaComNfce([nfceItem], [listItem], "room-1");

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(1);
    });
  });

  describe("Camada 2 — casamento exato por normalizarParaDeduplicar", () => {
    it("match quando normalizarParaDeduplicar coincide", async () => {
      const nfceItems = [makeParsedItem({ name: "Coca Cola 2L" })];
      const listItems = [makeListItem({ name: "Coca-Cola 2L" })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(0);
    });

    it("item da NFC-e sem fingerprint ainda casa pela camada 2", async () => {
      const nfceItems = [makeParsedItem({ name: "Creme de Leite 200g" })];
      const listItems = [makeListItem({ name: "Creme de Leite 200g", canonicalFingerprint: undefined })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
    });
  });

  describe("Camada 3 — casamento por contenção segura (≥2 tokens)", () => {
    it("a contenção segura casa quando há ≥2 tokens comuns", async () => {
      const nfceItems = [makeParsedItem({ name: "Feijao Carioca 1kg" })];
      const listItems = [makeListItem({ name: "Feijão Carioca" })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(0);
    });

    it("item com 1 token não gera match por contenção", async () => {
      const nfceItems = [makeParsedItem({ name: "Arroz Tio Joao 5kg" })];
      const listItems = [makeListItem({ name: "Arroz" })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(1);
    });

    it("ordem invertida ainda casa por contenção", async () => {
      const nfceItems = [makeParsedItem({ name: "BATATA PALHA SANTA HELENA" })];
      const listItems = [makeListItem({ name: "Santa Helena Batata Palha" })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
    });
  });

  describe("Entre camadas — fluxo misto", () => {
    it("alguns matcham, outros viram impulse", async () => {
      const fp = gerarFingerprintComoTexto("Leite Integral 1L");

      const nfceItems = [
        makeParsedItem({ name: "Leite Integral 1L" }),
        makeParsedItem({ name: "Ovo Branco 30un" }),
        makeParsedItem({ name: "Farofa Pronta 500g" }),
      ];
      const listItems = [
        makeListItem({ name: "Leite Integral 1L", canonicalFingerprint: fp }),
        makeListItem({ name: "Ovo Branco" }),
      ];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(2);
      expect(result.impulses).toHaveLength(1);
      expect(result.impulses[0].name).toBe("Farofa Pronta 500g");
    });

    it("cada item só pode ser casado uma vez", async () => {
      const nfceItems = [
        makeParsedItem({ name: "Arroz Branco 5kg" }),
        makeParsedItem({ name: "Arroz Branco 5kg" }),
      ];
      const listItems = [makeListItem({ name: "Arroz Branco 5kg" })];

      const result = await reconciliarListaComNfce(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(1);
    });
  });

  describe("addImpulseItems", () => {
    it("usa writeBatch para salvar todos os itens", async () => {
      const items = [
        makeParsedItem({ name: "Item Novo 1" }),
        makeParsedItem({ name: "Item Novo 2" }),
      ];

      await adicionarItensDeImpulso(items, "room-1");

      expect(mockWriteBatch).toHaveBeenCalledTimes(1);
      expect(mockTouchRoom).toHaveBeenCalledTimes(1);
    });

    it("mesma chave em dois reimports devolve os MESMOS ids de documento (R4 do §11)", async () => {
      const items = [
        makeParsedItem({ name: "Item Novo 1" }),
        makeParsedItem({ name: "Item Novo 2" }),
      ];
      const chave = "35211012345678900112000123456789123456789012";

      const idsDosDocumentos = () =>
        mockDoc.mock.calls
          .filter((chamada) => String(chamada[chamada.length - 1]).startsWith("nfce-"))
          .map((chamada) => String(chamada[chamada.length - 1]));

      mockDoc.mockClear();
      await adicionarItensDeImpulso(items, "room-1", chave);
      const primeiraRodada = idsDosDocumentos();

      mockDoc.mockClear();
      await adicionarItensDeImpulso(items, "room-1", chave);
      const segundaRodada = idsDosDocumentos();

      // O segundo import reproduz exatamente os caminhos do primeiro: o setDoc
      // sobrescreve as linhas da mesma nota em vez de duplicar documentos.
      expect(segundaRodada).toEqual(primeiraRodada);
      expect(primeiraRodada).toEqual([
        `nfce-${chave}-L0`,
        `nfce-${chave}-L1`,
      ]);
    });

    it("sem chave os ids continuam aleatórios (comportamento atual do fallback)", async () => {
      const items = [makeParsedItem({ name: "Item Novo 1" })];

      mockDoc.mockClear();
      await adicionarItensDeImpulso(items, "room-1");
      const estruturado = mockDoc.mock.calls.filter((chamada) =>
        String(chamada[chamada.length - 1]).startsWith("nfce-"),
      );

      expect(estruturado).toHaveLength(0);
      expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    });
  });

  describe("Casos de borda", () => {
    it("lista ativa vazia → todos os impulsos", async () => {
      const nfceItems = [
        makeParsedItem({ name: "Leite Integral 1L" }),
        makeParsedItem({ name: "Arroz Branco 5kg" }),
      ];

      const result = await reconciliarListaComNfce(nfceItems, [], "room-1");

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(2);
    });

    it("NFC-e vazia → sem matches, sem impulsos", async () => {
      const result = await reconciliarListaComNfce(
        [],
        [makeListItem({ name: "Arroz" })],
        "room-1",
      );

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(0);
    });
  });
});
