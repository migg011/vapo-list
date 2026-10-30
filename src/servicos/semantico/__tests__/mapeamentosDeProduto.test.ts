import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockGetDoc, mockSetDoc } = vi.hoisted(() => ({
  mockGetDoc: vi.fn(),
  mockSetDoc: vi.fn(),
}));

vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({}),
}));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, colecao: string, id: string) => ({ id, path: `${colecao}/${id}` }),
  getDoc: mockGetDoc,
  setDoc: mockSetDoc,
  collection: () => ({}),
}));

import { obterMapeamentoDeProduto, salvarMapeamentoDeProduto } from "../mapeamentosDeProduto";
import { ErroDePersistencia } from "@/servicos/erros/erros";

describe("mapeamentos de produto", () => {
  beforeEach(() => {
    mockGetDoc.mockReset();
    mockSetDoc.mockReset();
    mockSetDoc.mockResolvedValue(undefined);
  });

  it("devolve o mapeamento quando o documento existe", async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ displayName: "Arroz Tipo 1", categoryId: "graos", categoryLabel: "Grãos" }),
    });

    const mapeamento = await obterMapeamentoDeProduto("arroz tipo 1");

    expect(mapeamento?.displayName).toBe("Arroz Tipo 1");
    expect(mapeamento?.categoryId).toBe("graos");
  });

  it("devolve nulo quando o mapeamento não existe", async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });

    const mapeamento = await obterMapeamentoDeProduto("produto desconhecido");

    expect(mapeamento).toBeNull();
  });

  it("rejeita com ErroDePersistencia quando a leitura falha", async () => {
    // A falha de leitura não pode virar "não existe": o domínio precisa
    // distinguir o mapeamento ausente da consulta que não deu certo (§6).
    mockGetDoc.mockRejectedValue(new Error("rede indisponivel"));

    await expect(obterMapeamentoDeProduto("arroz tipo 1")).rejects.toThrow(ErroDePersistencia);
  });

  it("não grava quando o nome de origem é igual ao de exibição", async () => {
    await salvarMapeamentoDeProduto({ nomeBruto: "arroz", nomeDeExibicao: "arroz" });

    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it("grava o mapeamento quando os nomes são diferentes", async () => {
    await salvarMapeamentoDeProduto({
      nomeBruto: "arroz tp1",
      nomeDeExibicao: "Arroz Tipo 1",
      idDaCategoria: "graos",
      rotuloDaCategoria: "Grãos",
    });

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
  });
});
