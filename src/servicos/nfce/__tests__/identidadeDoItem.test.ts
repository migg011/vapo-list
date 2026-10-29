import { describe, it, expect } from "vitest";
import {
  gerarIdDeItemDaNfce,
  gerarIdFugazDoItem,
  gerarOrigemDeEscritaDaNfce,
} from "@/servicos/nfce/identidadeDoItem";

const CHAVE = "35211012345678900112000123456789123456789012";

describe("gerarIdDeItemDaNfce", () => {
  it("deriva o id da chave de acesso + índice da linha", () => {
    expect(gerarIdDeItemDaNfce(CHAVE, 3)).toBe(`nfce-${CHAVE}-L3`);
  });

  it("duas chamadas com os mesmos pares produzem o MESMO id (reimport idempotente)", () => {
    expect(gerarIdDeItemDaNfce(CHAVE, 0)).toBe(gerarIdDeItemDaNfce(CHAVE, 0));
  });

  it("linhas distintas produzem ids distintos dentro da mesma nota", () => {
    expect(gerarIdDeItemDaNfce(CHAVE, 0)).not.toBe(gerarIdDeItemDaNfce(CHAVE, 1));
  });

  it("notas distintas produzem ids distintos para a mesma linha", () => {
    expect(gerarIdDeItemDaNfce(CHAVE, 0)).not.toBe(gerarIdDeItemDaNfce(`99999999999999999999999999999999999999999999`, 0));
  });
});

describe("gerarOrigemDeEscritaDaNfce", () => {
  it("pareia com o id do item no mesmo formato", () => {
    expect(gerarOrigemDeEscritaDaNfce(CHAVE, 3)).toBe(`impulso-${CHAVE}-L3`);
  });
});

describe("gerarIdFugazDoItem", () => {
  it("produz ids aleatórios distintos entre si (fallback sem chave)", () => {
    expect(gerarIdFugazDoItem()).not.toBe(gerarIdFugazDoItem());
  });
});
