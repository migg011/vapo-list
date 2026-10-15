/**
 * Fluxo 4 — Edição manual NÃO passa pela guarda semântica.
 *
 * Mutações manuais (de quantidade e de preço) fluem pelo reconciliador central —
 * a ÚNICA autoridade de derivação monetária — e são imunes às regras de
 * monotonia do pipeline semântico. A guarda semântica existe para proteger o
 * usuário de previsões da IA, nunca para bloquear a própria edição.
 */

import { describe, it, expect } from "vitest";
import { reconciliarEstadoFinanceiro, reconciliar, reconciliarPatchCausal, criarSnapshotDoItem, reconciliacaoParaEstado } from "../reconciliador";
import { criarPatchCausal } from "../patchCausal";
import { criarContextoSemantico, aplicarEnriquecimentoSemanticoSeguro, enriquecimentoContemCamposFinanceiros } from "../guardaSemantica";
import type { Item } from "@/types";
import type { DadosDeEnriquecimento } from "../guardaSemantica";

const baseItem = (overrides: Partial<Item> = {}): Item => ({
  id: "i1",
  name: "Café",
  categoryId: "mercado",
  qty: 3,
  price: 5,
  totalPrice: 15,
  status: "pending",
  createdAt: 1000,
  authorityVersion: 9,
  semanticVersion: 0,
  ...overrides,
});

describe("Fluxo 4 — edição manual: autoridade do usuário sobre o guard semântico", () => {
  it("edição manual de preço 5 → 50: nunca rejeitado, precoTotal derivado para 150", () => {
    // O caminho manual (reconciliarPatchCausal) NÃO consulta a guarda semântica:
    // nenhuma regra de monotonia pode bloquear a edição do usuário.
    const patch = criarPatchCausal(baseItem(), "price_change", { price: 50 });
    const resultado = reconciliarPatchCausal(baseItem(), patch);

    expect("descartado" in resultado).toBe(false);
    if (!("descartado" in resultado)) {
      expect(resultado.payloadDeEscrita.price).toBe(50);
      expect(resultado.payloadDeEscrita.totalPrice).toBe(150);
      expect(resultado.payloadDeEscrita.authorityVersion).toBe(10);
    }
  });

  it("ponto flutuante: 0.1 × 3 deriva para 0.3 EXATO (round de 2 casas)", () => {
    // 0.1 * 3 em IEEE-754 = 0.30000000000000004 — o reconciliador centraliza
    // o Math.round(preco * qty * 100) / 100, eliminando a classe de regressão.
    const { estado } = reconciliarEstadoFinanceiro({ qty: 3, price: 0.1, totalPrice: 0.30000000000000004 });
    expect(estado.totalPrice).toBe(0.3);
    expect(estado.totalPrice === 0.3).toBe(true);
  });

  it("criarSnapshotDoItem + reconciliacaoParaEstado preservam o ida-e-volta manual", () => {
    const snapshot = criarSnapshotDoItem({ qty: 2, price: 7.25, totalPrice: 14.5 });
    const reconciliado = reconciliar(snapshot);
    expect(reconciliacaoParaEstado(reconciliado)).toEqual({ qty: 2, price: 7.25, totalPrice: 14.5 });
  });

  it("guarda semântica bloqueia previsão IA em item financeiramente resolvido (monotonia)", () => {
    const item = baseItem({ price: 5, totalPrice: 15 }); // 3 × 5 = 15 → resolvido
    const payload: DadosDeEnriquecimento = {
      canonicalFingerprint: "fp-cafe",
      canonicalName: "CAFÉ",
      displayName: "Café",
      categoryId: "mercado",
      categoryLabel: "Mercado",
      confidence: 0.9,
      source: "ai",
    };

    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, payload, criarContextoSemantico(item));

    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain("financially resolved");
  });

  it("guarda semântica bloqueia payload da IA que tente carregar campo financeiro", () => {
    const item = baseItem({ totalPrice: 10 }); // não resolvido → passa na monotonia
    const payload = {
      canonicalFingerprint: "fp-cafe",
      canonicalName: "CAFÉ",
      displayName: "Café",
      categoryId: "mercado",
      categoryLabel: "Mercado",
      confidence: 0.9,
      source: "ai",
      totalPrice: 999, // tentativa de sobrescrita monetária
    };

    expect(enriquecimentoContemCamposFinanceiros(payload as DadosDeEnriquecimento)).toBe("totalPrice");
    expect(aplicarEnriquecimentoSemanticoSeguro(item, payload as DadosDeEnriquecimento, criarContextoSemantico(item)).aplicado).toBe(false);
  });
});
