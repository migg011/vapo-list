import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockGetDoc, mockGetDocs } = vi.hoisted(() => ({
  mockGetDoc: vi.fn(),
  mockGetDocs: vi.fn(),
}));

vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({}),
}));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, colecao: string, id: string) => ({ id, path: `${colecao}/${id}` }),
  getDoc: mockGetDoc,
  setDoc: vi.fn(),
  getDocs: mockGetDocs,
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
}));

import { buscarPorEan } from "../busca";
import {
  registrarAPartirDoBruto,
  atualizarOuInserirEntrada,
  limparDicionario,
} from "@/servicos/semantico/dicionario";
import { definirBandeira, reiniciarBandeiras } from "@/servicos/semantico/bandeirasDeFuncionalidade";
import { limparMetricasSemanticas } from "@/servicos/semantico/metricas";

describe("busca por EAN no dicionario", () => {
  beforeEach(() => {
    reiniciarBandeiras();
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);
    limparDicionario();
    limparMetricasSemanticas();
    mockGetDoc.mockReset();
    mockGetDocs.mockReset();
  });

  it("encontra a entrada cujo EAN foi registrado", async () => {
    const entrada = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");
    atualizarOuInserirEntrada({ ...entrada, eans: ["7891000315507"] });

    const encontrada = await buscarPorEan("7891000315507");

    expect(encontrada?.categoryId).toBe("graos");
  });

  it("ignora os separadores do EAN informado", async () => {
    const entrada = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");
    atualizarOuInserirEntrada({ ...entrada, eans: ["7891000315507"] });

    const encontrada = await buscarPorEan("78910-00315-507");

    expect(encontrada?.categoryId).toBe("graos");
  });

  it("devolve nulo para um EAN desconhecido", async () => {
    const encontrada = await buscarPorEan("0000000000000");

    expect(encontrada).toBeNull();
  });

  it("devolve nulo para um EAN curto demais", async () => {
    const encontrada = await buscarPorEan("1234");

    expect(encontrada).toBeNull();
  });

  it("consulta a camada L2 quando a funcionalidade do Firestore esta ativa", async () => {
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", true);
    const esperada = {
      canonicalFingerprint: "v1__x__arroz__x__x",
      canonicalName: "ARROZ",
      displayName: "Arroz",
      categoryId: "graos",
      categoryLabel: "Graos",
      source: "heuristic" as const,
      confidence: { level: "medium" as const, score: 0.6 },
      reviewed: false,
      normalizerVersion: "1.0.0",
      updatedAt: 1,
      eans: ["7891000315507"],
    };
    mockGetDocs.mockResolvedValue({ empty: false, docs: [{ data: () => esperada }] });

    const encontrada = await buscarPorEan("7891000315507");

    expect(encontrada?.categoryId).toBe("graos");
    expect(mockGetDocs).toHaveBeenCalledTimes(1);
  });
});
