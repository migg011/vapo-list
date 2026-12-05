import { describe, expect, it } from "vitest";
import { transcreverNomeGravado } from "@/servicos/nfce/transcreverNomeGravado";

describe("transcreverNomeGravado", () => {
  it("transcreve o nome fiscal bruto guardado sem transcrição", () => {
    expect(
      transcreverNomeGravado("SAB GRANADO GLIC LAVANDA 90G", "SAB GRANADO GLIC LAVANDA 90G"),
    ).toBe("Sabonete Granado Glicerinado Lavanda 90 g");
  });

  it("completa uma transcrição antiga que ficou pela metade", () => {
    expect(
      transcreverNomeGravado("Sab Granado Glic Lavanda 90 g", "SAB GRANADO GLIC LAVANDA 90G"),
    ).toBe("Sabonete Granado Glicerinado Lavanda 90 g");
  });

  it("preserva o nome que o usuário renomeou", () => {
    expect(
      transcreverNomeGravado("Sabonete do banheiro", "SAB GRANADO GLIC LAVANDA 90G"),
    ).toBeNull();
  });

  it("preserva um nome humano curto mesmo com nome bruto fiscal", () => {
    expect(transcreverNomeGravado("Sabonete", "SAB GRANADO GLIC LAVANDA 90G")).toBeNull();
  });

  it("não muda o nome que já está transcrito", () => {
    expect(
      transcreverNomeGravado(
        "Sabonete Granado Glicerinado Lavanda 90 g",
        "SAB GRANADO GLIC LAVANDA 90G",
      ),
    ).toBeNull();
  });

  it("é idempotente: o resultado da primeira passada não muda na segunda", () => {
    const primeira = transcreverNomeGravado("FEIJ PTO KICALDO 1KG", "FEIJ PTO KICALDO 1KG");
    expect(primeira).toBe("Feijão Preto Kicaldo 1 kg");
    expect(transcreverNomeGravado(primeira!, "FEIJ PTO KICALDO 1KG")).toBeNull();
  });

  it("usa o próprio nome atual quando não existe nome bruto", () => {
    expect(transcreverNomeGravado("FEIJ PTO KICALDO 1KG")).toBe("Feijão Preto Kicaldo 1 kg");
  });

  it("não mexe em nome já transcrito quando não existe nome bruto", () => {
    expect(transcreverNomeGravado("Feijão Preto Kicaldo 1 kg")).toBeNull();
  });

  it("não mexe em nome humano que só difere na capitalização", () => {
    expect(transcreverNomeGravado("arroz")).toBeNull();
  });

  it("preserva uma troca de variante feita pelo usuário", () => {
    expect(transcreverNomeGravado("Leite Desnatado", "LEITE INTEGRAL 1L")).toBeNull();
  });

  it("devolve null para nome vazio, em branco ou ausente", () => {
    expect(transcreverNomeGravado("")).toBeNull();
    expect(transcreverNomeGravado("   ")).toBeNull();
    expect(transcreverNomeGravado(undefined as unknown as string)).toBeNull();
  });

  it("não inventa expansão para nome de marca ambíguo", () => {
    expect(transcreverNomeGravado("MAC FUJI", "MAC FUJI")).toBeNull();
  });
});
