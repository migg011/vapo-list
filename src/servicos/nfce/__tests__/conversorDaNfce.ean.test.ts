import { vi, describe, it, expect, beforeEach } from "vitest";
import type {
  EntradaDoDicionarioSemantico,
  ResultadoDaBuscaSemantica,
} from "@/servicos/semantico/tipos";
import type { ProdutoDaNfce } from "@/servicos/nfce/tipos";

// Fronteira do Firestore mockada (§10): nada aqui depende de rede.
vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({}),
  db: {},
}));

vi.mock("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  setDoc: vi.fn(async () => {}),
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
  serverTimestamp: () => "SERVER_TS",
}));

const mockBuscarSemantica = vi.hoisted(() =>
  vi.fn<(nome: string) => Promise<ResultadoDaBuscaSemantica>>(),
);

const mockAtualizarOuInserir = vi.hoisted(() =>
  vi.fn<(entrada: EntradaDoDicionarioSemantico) => EntradaDoDicionarioSemantico>(),
);

vi.mock("@/servicos/semantico/dicionario", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/servicos/semantico/dicionario")>();
  return {
    ...real,
    buscarSemantica: mockBuscarSemantica,
    atualizarOuInserirEntrada: mockAtualizarOuInserir,
  };
});

import { converterItensDaNfce } from "@/servicos/nfce/converterItensDaNfce";

const EAN_DO_ARROZ = "7891000315507";
const EAN_DO_FEIJAO = "7894900011517";

const BUSCA_SEM_ACERTO: ResultadoDaBuscaSemantica = {
  acerto: false,
  entrada: undefined,
  fingerprint: "",
};

function entradaDeTeste(): EntradaDoDicionarioSemantico {
  return {
    canonicalFingerprint: "impressao-digital-de-teste",
    canonicalName: "Arroz 5kg",
    displayName: "Arroz 5 kg",
    categoryId: "alimentos",
    categoryLabel: "Alimentos",
    source: "heuristic",
    confidence: { level: "medium", score: 0.6 },
    reviewed: false,
    updatedAt: 0,
    normalizerVersion: "1.0.0",
    eans: [],
  };
}

function itemComEan(ean: string, nome: string, extras: Partial<ProdutoDaNfce> = {}): ProdutoDaNfce {
  return { name: `${ean} ${nome}`, qty: 1, price: 10, ...extras };
}

beforeEach(() => {
  mockBuscarSemantica.mockReset();
  mockBuscarSemantica.mockResolvedValue(BUSCA_SEM_ACERTO);
  mockAtualizarOuInserir.mockReset();
  mockAtualizarOuInserir.mockImplementation((entrada) => entrada);
});

describe("converterItensDaNfce — registro de EAN (S1 do §11)", () => {
  it("faz uma única busca semântica por item com EAN", async () => {
    const itens = await converterItensDaNfce([
      itemComEan(EAN_DO_ARROZ, "ARROZ 5KG"),
      itemComEan(EAN_DO_FEIJAO, "FEIJAO 1KG"),
    ]);

    expect(itens).toHaveLength(2);
    // Uma busca por item (a pré-leitura). Antes da correção eram duas:
    // a pré-leitura + o registro de EAN relendo o dicionário.
    expect(mockBuscarSemantica).toHaveBeenCalledTimes(2);
  });

  it("anexa o EAN à entrada encontrada na pré-leitura, sem reler o dicionário", async () => {
    const entrada = entradaDeTeste();
    mockBuscarSemantica.mockResolvedValue({
      acerto: true,
      entrada,
      fingerprint: entrada.canonicalFingerprint,
    });

    await converterItensDaNfce([itemComEan(EAN_DO_ARROZ, "ARROZ 5KG")]);

    expect(mockBuscarSemantica).toHaveBeenCalledTimes(1);
    expect(mockAtualizarOuInserir).toHaveBeenCalledTimes(1);
    const entradaAtualizada = mockAtualizarOuInserir.mock.calls[0]?.[0];
    expect(entradaAtualizada?.eans).toContain(EAN_DO_ARROZ);
  });

  it("mantém o registro autônomo quando a pré-leitura pulou o item (preço negativo)", async () => {
    const entrada = entradaDeTeste();
    mockBuscarSemantica.mockResolvedValue({
      acerto: true,
      entrada,
      fingerprint: entrada.canonicalFingerprint,
    });

    const itens = await converterItensDaNfce([
      itemComEan(EAN_DO_ARROZ, "DESCONTO DA NOTA", { price: -5 }),
    ]);

    expect(itens).toHaveLength(1);
    expect(mockBuscarSemantica).toHaveBeenCalledTimes(1);
    expect(mockAtualizarOuInserir).toHaveBeenCalledTimes(1);
    const entradaAtualizada = mockAtualizarOuInserir.mock.calls[0]?.[0];
    expect(entradaAtualizada?.eans).toContain(EAN_DO_ARROZ);
  });

  it("não registra EAN quando o nome do produto não traz o código", async () => {
    await converterItensDaNfce([itemComEan("", "ARROZ 5KG")]);

    expect(mockBuscarSemantica).toHaveBeenCalledTimes(1);
    expect(mockAtualizarOuInserir).not.toHaveBeenCalled();
  });
});
