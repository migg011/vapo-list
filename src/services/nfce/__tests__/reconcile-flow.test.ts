import { describe, it, expect, vi, beforeEach } from "vitest";
import { gerarFingerprintComoTexto } from "@/services/semantico/fingerprint";

/* ────────────────────────── Mocks ────────────────────────── */

const mockWriteThrough = vi.hoisted(() => vi.fn());
const mockTouchRoom = vi.hoisted(() => vi.fn());
const mockWriteBatch = vi.hoisted(() => vi.fn(() => ({
  set: vi.fn(),
  commit: vi.fn().mockResolvedValue(undefined),
})));
const mockDoc = vi.hoisted(() => vi.fn((...args: unknown[]) => ({ _path: args })));

vi.mock("@/services/offline/writeThrough", () => ({
  writeThrough: mockWriteThrough,
}));

vi.mock("@/lib/firebase", () => ({
  db: "db-mock",
}));

vi.mock("@/lib/firebaseUtils", () => ({
  touchRoom: mockTouchRoom,
}));

vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "server-ts"),
  writeBatch: mockWriteBatch,
}));

/* ────────────────────────── Helpers ──────────────────────── */

import { reconcileListWithNFCe, addImpulseItems } from "../reconcileListWithNFCe";
import type { ParsedItem } from "@/lib/parseSimpleList";
import type { Item } from "@/types";

function makeParsedItem(overrides: Partial<ParsedItem> = {}): ParsedItem {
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

/* ────────────────────────── Tests ────────────────────────── */

describe("reconcileListWithNFCe — flow de reconciliação", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    itemCounter = 0;
  });

  describe("Layer 1 — fingerprint match", () => {
    it("match por fingerprint exato", async () => {
      const name = "Arroz Branco 5kg";
      const fp = gerarFingerprintComoTexto(name);

      const nfceItems = [makeParsedItem({ name })];
      const listItems = [makeListItem({ name, canonicalFingerprint: fp })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(0);
      expect(mockWriteThrough).toHaveBeenCalledTimes(1);
    });

    it("fingerprint mismatch cai para prox layer mesmo sem match", async () => {
      const nfceItem = makeParsedItem({ name: "Leite Integral 1L" });
      const listItem = makeListItem({
        name: "Requeijao Cremoso 200g",
        canonicalFingerprint: "v1__requeijao__cremoso__200g",
      });

      const result = await reconcileListWithNFCe([nfceItem], [listItem], "room-1");

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(1);
    });
  });

  describe("Layer 2 — normalizeForDedup exact match", () => {
    it("match quando normalizeForDedup coincide", async () => {
      const nfceItems = [makeParsedItem({ name: "Coca Cola 2L" })];
      const listItems = [makeListItem({ name: "Coca-Cola 2L" })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(0);
    });

    it("NFC-e item sem fingerprint ainda matcha via layer 2", async () => {
      const nfceItems = [makeParsedItem({ name: "Creme de Leite 200g" })];
      const listItems = [makeListItem({ name: "Creme de Leite 200g", canonicalFingerprint: undefined })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
    });
  });

  describe("Layer 3 — safe containment match (≥2 tokens)", () => {
    it("contenção segura matcha quando ≥2 tokens comuns", async () => {
      const nfceItems = [makeParsedItem({ name: "Feijao Carioca 1kg" })];
      const listItems = [makeListItem({ name: "Feijão Carioca" })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
      expect(result.impulses).toHaveLength(0);
    });

    it("item com 1 token nao gera match via contenção", async () => {
      const nfceItems = [makeParsedItem({ name: "Arroz Tio Joao 5kg" })];
      const listItems = [makeListItem({ name: "Arroz" })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(1);
    });

    it("ordem invertida ainda matcha via contenção", async () => {
      const nfceItems = [makeParsedItem({ name: "BATATA PALHA SANTA HELENA" })];
      const listItems = [makeListItem({ name: "Santa Helena Batata Palha" })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(1);
    });
  });

  describe("Cross-layer — fluxo misto", () => {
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

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

      expect(result.matched).toHaveLength(2);
      expect(result.impulses).toHaveLength(1);
      expect(result.impulses[0].name).toBe("Farofa Pronta 500g");
    });

    it("cada item so pode ser matchado uma vez", async () => {
      const nfceItems = [
        makeParsedItem({ name: "Arroz Branco 5kg" }),
        makeParsedItem({ name: "Arroz Branco 5kg" }),
      ];
      const listItems = [makeListItem({ name: "Arroz Branco 5kg" })];

      const result = await reconcileListWithNFCe(nfceItems, listItems, "room-1");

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

      await addImpulseItems(items, "room-1");

      expect(mockWriteBatch).toHaveBeenCalledTimes(1);
      expect(mockTouchRoom).toHaveBeenCalledTimes(1);
    });
  });

  describe("Casos de borda", () => {
    it("lista ativa vazia → todos impulses", async () => {
      const nfceItems = [
        makeParsedItem({ name: "Leite Integral 1L" }),
        makeParsedItem({ name: "Arroz Branco 5kg" }),
      ];

      const result = await reconcileListWithNFCe(nfceItems, [], "room-1");

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(2);
    });

    it("NFC-e vazia → sem matches, sem impulses", async () => {
      const result = await reconcileListWithNFCe(
        [],
        [makeListItem({ name: "Arroz" })],
        "room-1",
      );

      expect(result.matched).toHaveLength(0);
      expect(result.impulses).toHaveLength(0);
    });
  });
});
