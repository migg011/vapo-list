import { describe, expect, it } from "vitest";
import { chaveDoApelido } from "../chaveDoApelido";

describe("chave do apelido de produto", () => {
  it("ignora caixa, acento, pontuação e espaço repetido", () => {
    const referencia = chaveDoApelido("BISC CHOC 180G");
    expect(referencia).not.toBeNull();
    expect(chaveDoApelido("  bisc  choc, 180 g  ")).toBe(referencia);
    expect(chaveDoApelido("Biscoito Chocolate 180g")).not.toBeNull();
  });

  it("não depende da ordem das palavras", () => {
    expect(chaveDoApelido("Arroz Faccio 1kg")).toBe(chaveDoApelido("1kg Faccio Arroz"));
  });

  it("é determinística entre chamadas", () => {
    const primeira = chaveDoApelido("Leite Integral Tirol 1L");
    expect(chaveDoApelido("Leite Integral Tirol 1L")).toBe(primeira);
  });

  it("separa produtos diferentes", () => {
    expect(chaveDoApelido("Sabao em Po")).not.toBe(chaveDoApelido("Sabonete Dove"));
  });

  it("usa hífen no lugar de espaço para virar id de documento", () => {
    const chave = chaveDoApelido("Arroz Faccio 1kg");
    expect(chave).toMatch(/^[a-z0-9-]+$/);
    expect(chave?.includes(" ")).toBe(false);
    expect(chave?.startsWith("arroz") || chave?.startsWith("1")).toBe(true);
  });

  it("devolve null quando nada identifica o produto", () => {
    expect(chaveDoApelido("")).toBeNull();
    expect(chaveDoApelido("   ")).toBeNull();
    expect(chaveDoApelido("???")).toBeNull();
  });
});
