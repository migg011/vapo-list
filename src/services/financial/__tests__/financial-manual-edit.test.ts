/**
 * Fluxo 4 — Edição manual NÃO passa pelo semanticGuard.
 *
 * Mutações manuais (updateQty/updatePrice) fluem pelo reconciliator central —
 * a ÚNICA autoridade de derivação monetária — e são imunes às regras de
 * monotonia do pipeline semântico. O semanticGuard existe para proteger o
 * usuário de previsões da IA, nunca para bloquear a própria edição.
 */

import { describe, it, expect } from "vitest";
import { reconcileFinancialState, reconcile, reconcileCausalPatch, snapshotFromItem, reconciliationToState } from "../reconciliator";
import { createCausalPatch } from "../causalPatch";
import { createSemanticContext, safeApplySemanticToItem, enrichmentContainsFinancialFields } from "../semanticGuard";
import type { Item } from "@/types";
import type { EnrichmentPayload } from "../semanticGuard";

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
    // O caminho manual (reconcileCausalPatch) NÃO consulta o semanticGuard:
    // nenhuma regra de monotonia pode bloquear a edição do usuário.
    const patch = createCausalPatch(baseItem(), "price_change", { price: 50 });
    const result = reconcileCausalPatch(baseItem(), patch);

    expect("discarded" in result).toBe(false);
    if (!("discarded" in result)) {
      expect(result.writePayload.price).toBe(50);
      expect(result.writePayload.totalPrice).toBe(150);
      expect(result.writePayload.authorityVersion).toBe(10);
    }
  });

  it("ponto flutuante: 0.1 × 3 deriva para 0.3 EXATO (round de 2 casas)", () => {
    // 0.1 * 3 em IEEE-754 = 0.30000000000000004 — o reconciliator centraliza
    // o Math.round(price * qty * 100) / 100, eliminando a classe de regressão.
    const { state } = reconcileFinancialState({ qty: 3, price: 0.1, totalPrice: 0.30000000000000004 });
    expect(state.totalPrice).toBe(0.3);
    expect(state.totalPrice === 0.3).toBe(true);
  });

  it("snapshotFromItem + reconciliationToState preservam o roundtrip manual", () => {
    const s = snapshotFromItem({ qty: 2, price: 7.25, totalPrice: 14.5 });
    const r = reconcile(s);
    expect(reconciliationToState(r)).toEqual({ qty: 2, price: 7.25, totalPrice: 14.5 });
  });

  it("semanticGuard bloqueia previsão IA em item financeiramente resolvido (monotonia)", () => {
    const item = baseItem({ price: 5, totalPrice: 15 }); // 3 × 5 = 15 → resolvido
    const payload: EnrichmentPayload = {
      canonicalFingerprint: "fp-cafe",
      canonicalName: "CAFÉ",
      displayName: "Café",
      categoryId: "mercado",
      categoryLabel: "Mercado",
      confidence: 0.9,
      source: "ai",
    };

    const result = safeApplySemanticToItem(item, payload, createSemanticContext(item));

    expect(result.applied).toBe(false);
    expect(result.reason).toContain("financially resolved");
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

    expect(enrichmentContainsFinancialFields(payload as EnrichmentPayload)).toBe("totalPrice");
    expect(safeApplySemanticToItem(item, payload as EnrichmentPayload, createSemanticContext(item)).applied).toBe(false);
  });
});
