import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockGetDoc, mockSetDoc, mockGetDocs } = vi.hoisted(() => ({
  mockGetDoc: vi.fn(),
  mockSetDoc: vi.fn(),
  mockGetDocs: vi.fn(),
}));

vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({}),
}));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, colecao: string, id: string) => ({ id, path: `${colecao}/${id}` }),
  getDoc: mockGetDoc,
  setDoc: mockSetDoc,
  getDocs: mockGetDocs,
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
}));

import {
  buscarNoFirestore,
  buscarNoFirestorePorEan,
  atualizarOuInserirNoFirestore,
  hidratarEntradasPrincipais,
} from "../repositorio";
import { definirBandeira, reiniciarBandeiras } from "../bandeirasDeFuncionalidade";
import { limparMetricasSemanticas } from "../metricas";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import type { EntradaDoDicionarioSemantico } from "../tipos";

function entrada(overrides: Partial<EntradaDoDicionarioSemantico> = {}): EntradaDoDicionarioSemantico {
  return {
    canonicalFingerprint: "v1__x__arroz__x__x",
    canonicalName: "ARROZ",
    displayName: "Arroz",
    categoryId: "graos",
    categoryLabel: "Graos",
    source: "heuristic",
    confidence: { level: "medium", score: 0.6 },
    reviewed: false,
    normalizerVersion: "1.0.0",
    updatedAt: 1,
    ...overrides,
  };
}

describe("repositorio do dicionario semantico", () => {
  beforeEach(() => {
    reiniciarBandeiras();
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", true);
    limparMetricasSemanticas();
    mockGetDoc.mockReset();
    mockSetDoc.mockReset();
    mockGetDocs.mockReset();
    mockSetDoc.mockResolvedValue(undefined);
  });

  describe("buscarNoFirestore", () => {
    it("devolve a entrada quando o documento existe", async () => {
      const esperada = entrada();
      mockGetDoc.mockResolvedValue({ exists: () => true, data: () => esperada });

      const encontrada = await buscarNoFirestore(esperada.canonicalFingerprint);

      expect(encontrada?.categoryId).toBe("graos");
    });

    it("devolve nulo quando o documento nao existe", async () => {
      mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });

      const encontrada = await buscarNoFirestore("v1__x__inexistente__x__x");

      expect(encontrada).toBeNull();
    });

    it("rejeita com ErroDePersistencia quando a leitura falha", async () => {
      // A falha de leitura não pode virar "não existe": o domínio precisa
      // distinguir o dicionário vazio da consulta que não deu certo (§6).
      mockGetDoc.mockRejectedValue(new Error("rede indisponivel"));

      await expect(buscarNoFirestore("v1__x__arroz__x__x")).rejects.toThrow(ErroDePersistencia);
    });

    it("nao consulta o Firestore com a funcionalidade desligada", async () => {
      definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);

      const encontrada = await buscarNoFirestore("v1__x__arroz__x__x");

      expect(encontrada).toBeNull();
      expect(mockGetDoc).not.toHaveBeenCalled();
    });
  });

  describe("buscarNoFirestorePorEan", () => {
    it("devolve a entrada quando a consulta encontra documentos", async () => {
      const esperada = entrada();
      mockGetDocs.mockResolvedValue({ empty: false, docs: [{ data: () => esperada }] });

      const encontrada = await buscarNoFirestorePorEan("7891000315507");

      expect(encontrada?.categoryId).toBe("graos");
    });

    it("devolve nulo quando a consulta nao encontra documentos", async () => {
      mockGetDocs.mockResolvedValue({ empty: true, docs: [] });

      const encontrada = await buscarNoFirestorePorEan("0000000000000");

      expect(encontrada).toBeNull();
    });

    it("rejeita com ErroDePersistencia quando a consulta falha", async () => {
      // A falha de leitura não pode virar "não existe": o domínio precisa
      // distinguir o dicionário vazio da consulta que não deu certo (§6).
      mockGetDocs.mockRejectedValue(new Error("rede indisponivel"));

      await expect(buscarNoFirestorePorEan("7891000315507")).rejects.toThrow(ErroDePersistencia);
    });

    it("nao consulta o Firestore com a funcionalidade desligada", async () => {
      definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);

      const encontrada = await buscarNoFirestorePorEan("7891000315507");

      expect(encontrada).toBeNull();
      expect(mockGetDocs).not.toHaveBeenCalled();
    });
  });

  describe("atualizarOuInserirNoFirestore", () => {
    it("grava a entrada quando o documento ainda nao existe", async () => {
      mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
      const nova = entrada();

      const gravado = await atualizarOuInserirNoFirestore(nova);

      expect(gravado).toBe(true);
      expect(mockSetDoc).toHaveBeenCalledTimes(1);
    });

    it("nao grava quando a funcionalidade esta desligada", async () => {
      definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);

      const gravado = await atualizarOuInserirNoFirestore(entrada());

      expect(gravado).toBe(false);
      expect(mockSetDoc).not.toHaveBeenCalled();
    });

    it("preserva uma entrada ja revisada", async () => {
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => entrada({ reviewed: true, source: "manual" }),
      });

      const gravado = await atualizarOuInserirNoFirestore(entrada());

      expect(gravado).toBe(true);
      expect(mockSetDoc).not.toHaveBeenCalled();
    });

    it("preserva uma entrada manual contra uma atualizacao automatica", async () => {
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => entrada({ reviewed: false, source: "manual" }),
      });

      const gravado = await atualizarOuInserirNoFirestore(entrada({ source: "heuristic" }));

      expect(gravado).toBe(true);
      expect(mockSetDoc).not.toHaveBeenCalled();
    });

    it("bloqueia a segunda gravacao do mesmo fingerprint dentro do periodo de carencia", async () => {
      mockGetDoc.mockResolvedValue({
        exists: () => true,
        data: () => entrada({ reviewed: false, source: "heuristic" }),
      });
      // Fingerprint exclusivo deste teste: o periodo de carencia e estado do modulo.
      const nova = entrada({ canonicalFingerprint: "v1__x__carencia__x__x" });

      const primeira = await atualizarOuInserirNoFirestore(nova);
      const segunda = await atualizarOuInserirNoFirestore(nova);

      expect(primeira).toBe(true);
      expect(segunda).toBe(false);
      expect(mockSetDoc).toHaveBeenCalledTimes(1);
    });

    it("devolve falso quando a gravacao falha", async () => {
      mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
      mockSetDoc.mockRejectedValue(new Error("permissao negada"));

      const gravado = await atualizarOuInserirNoFirestore(entrada());

      expect(gravado).toBe(false);
    });
  });

  describe("hidratarEntradasPrincipais", () => {
    it("devolve as entradas lidas do Firestore", async () => {
      mockGetDocs.mockResolvedValue({
        empty: false,
        docs: [{ data: () => entrada() }, { data: () => entrada({ canonicalFingerprint: "v1__x__leite__x__x" }) }],
      });

      const entradas = await hidratarEntradasPrincipais(2);

      expect(entradas).toHaveLength(2);
      expect(entradas[0].categoryId).toBe("graos");
    });

    it("devolve uma lista vazia quando a hidratacao falha", async () => {
      mockGetDocs.mockRejectedValue(new Error("rede indisponivel"));

      const entradas = await hidratarEntradasPrincipais();

      expect(entradas).toEqual([]);
    });
  });
});
