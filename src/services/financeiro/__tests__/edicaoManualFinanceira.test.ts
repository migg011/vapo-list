/**
 * Fluxo 4 — Edição manual NÃO passa pelo semanticGuard.
 *
 * Mutações manuais (updateQty/updatePrice) fluem pelo reconciliator central —
 * a ÚNICA autoridade de derivação monetária — e são imunes às regras de
 * monotonia do pipeline semântico. O semanticGuard existe para proteger o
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
  it("updatePrice manual 5 → 50: rejeitado NUNCA, totalPrice derivado a 150", () => {
    // O caminho manual (reconciliarPatchCausal) NÃO consulta o semanticGuard:
    // nenhuma regra de monotonia pode bloquear a edição do usuário.
    const patch = criarPatchCausal(baseItem(), "price_change", { price: 50 });
    const result = reconciliarPatchCausal(baseItem(), patch);

    expect("descartado" in result).toBe(false);
    if (!("descartado" in result)) {
      expect(result.payloadDeEscrita.price).toBe(50);
      expect(result.payloadDeEscrita.totalPrice).toBe(150);
      expect(result.payloadDeEscrita.authorityVersion).toBe(10);
    }
  });

  it("ponto flutuante: 0.1 × 3 deriva para 0.3 EXATO (round de 2 casas)", () => {
    // 0.1 * 3 em IEEE-754 = 0.30000000000000004 — o reconciliator centraliza
    // o Math.round(price * qty * 100) / 100, eliminando a classe de regressão.
    const { state } = reconciliarEstadoFinanceiro({ qty: 3, price: 0.1, totalPrice: 0.30000000000000004 });
    expect(state.totalPrice).toBe(0.3);
    expect(state.totalPrice === 0.3).toBe(true);
  });

  it("criarSnapshotDoItem + reconciliacaoParaEstado preservam o roundtrip manual", () => {
    const s = criarSnapshotDoItem({ qty: 2, price: 7.25, totalPrice: 14.5 });
    const r = reconciliar(s);
    expect(reconciliacaoParaEstado(r)).toEqual({ qty: 2, price: 7.25, totalPrice: 14.5 });
  });

  it("semanticGuard bloqueia previsão IA em item financeiramente resolvido (monotonia)", () => {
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

    const result = aplicarEnriquecimentoSemanticoSeguro(item, payload, criarContextoSemantico(item));

    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain("financially resolved");
  });

  it("semanticGuard bloqueia payload da IA que tente carregar campo financeiro", () => {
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
