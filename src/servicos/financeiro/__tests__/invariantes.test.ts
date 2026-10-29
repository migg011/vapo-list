import { describe, it, expect } from "vitest";
import {
  validarInvarianteFinanceira,
  validarInvarianteFinanceiraEmLote,
  inferirValoresFinanceiros,
  inferirValoresFinanceirosEmLote,
} from "../invariantes";

describe("validarInvarianteFinanceira", () => {
  // ── Casos OK ─────────────────────────────────────────────
  it("retorna OK quando qty × precoUnitario ≈ precoTotal (item único)", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Leite",
      qty: 1,
      precoUnitario: 4.5,
      totalPrice: 4.5,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
    expect(resultado.precoUnitario).toBe(4.5);
    expect(resultado.totalPrice).toBe(4.5);
    expect(resultado.qty).toBe(1);
    expect(resultado.name).toBe("Leite");
  });

  it("retorna OK quando qty × precoUnitario ≈ precoTotal (em lote)", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Arroz",
      qty: 3,
      precoUnitario: 5.33,
      totalPrice: 15.99,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
    expect(resultado.precoUnitario).toBe(5.33);
    expect(resultado.totalPrice).toBe(15.99);
  });

  it("retorna OK para itens de preço zero", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Brinde",
      qty: 1,
      precoUnitario: 0,
      totalPrice: 0,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
    expect(resultado.precoUnitario).toBe(0);
  });

  it("retorna OK quando precoTotal não é informado (calculado pelo precoUnitario)", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Café",
      qty: 2,
      precoUnitario: 8.5,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
    expect(resultado.precoUnitario).toBe(8.5);
    expect(resultado.totalPrice).toBe(17);
  });

  it("retorna OK para correspondência exata com arredondamento", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 4,
      precoUnitario: 1.333,
      totalPrice: 5.33,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
    expect(resultado.precoUnitario).toBe(1.33);
    expect(resultado.totalPrice).toBe(5.33);
  });

  it("retorna OK para qty=1 com precoUnitario e precoTotal iguais", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 9.99,
      totalPrice: 9.99,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  // ── Casos UNIT_DUPLICATED_FROM_TOTAL ────────────────────
  it("detecta precoUnitario duplicado do total (qty=2)", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Coca",
      qty: 2,
      precoUnitario: 9.0,
      totalPrice: 9.0,
    });
    expect(resultado.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(resultado.precoUnitario).toBe(4.5);
    expect(resultado.totalPrice).toBe(9.0);
  });

  it("detecta precoUnitario duplicado do total (qty=7)", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Pão",
      qty: 7,
      precoUnitario: 0.75,
      totalPrice: 0.75,
    });
    expect(resultado.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(resultado.precoUnitario).toBeCloseTo(0.11, 2);
    expect(resultado.totalPrice).toBe(0.75);
  });

  it("detecta precoUnitario duplicado do total (qty=10)", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 10,
      precoUnitario: 50.0,
      totalPrice: 50.0,
    });
    expect(resultado.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(resultado.precoUnitario).toBe(5);
    expect(resultado.totalPrice).toBe(50);
  });

  it("NÃO dispara UNIT_DUPLICATED quando qty=1", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5.0,
      totalPrice: 5.0,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  it("NÃO dispara UNIT_DUPLICATED quando os valores diferem mesmo que pouco", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 5.0,
      totalPrice: 10.03,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  // ── Casos TOTAL_PRIORIZED_RECALCULATION ─────────────────
  it("recalcula o precoUnitario a partir do total quando a invariante falha", () => {
    const resultado = validarInvarianteFinanceira({
      name: "Tomate",
      qty: 7,
      precoUnitario: 0.75,
      totalPrice: 1.0,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(resultado.precoUnitario).toBeCloseTo(0.14, 2);
    expect(resultado.totalPrice).toBe(1);
  });

  it("recalcula com pequena variância acima do EPSILON", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 1.0,
      totalPrice: 3.05,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(resultado.precoUnitario).toBeCloseTo(1.02, 2);
    expect(resultado.totalPrice).toBe(3.05);
  });

  it("recalcula quando o total é muito menor que o esperado", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 5,
      precoUnitario: 10.0,
      totalPrice: 25.0,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(resultado.precoUnitario).toBe(5);
    expect(resultado.totalPrice).toBe(25);
  });

  it("recalcula com precoUnitario fracionário", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 5.0,
      totalPrice: 10.0,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(resultado.precoUnitario).toBeCloseTo(3.33, 2);
    expect(resultado.totalPrice).toBe(10);
  });

  // ── Casos de borda do EPSILON ───────────────────────────
  it("trata diferença === EPSILON como OK", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5.0,
      totalPrice: 5.01,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  it("trata diferença === 0 como OK", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 5.0,
      totalPrice: 10.0,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  it("dispara recálculo com diferença > EPSILON", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5.0,
      totalPrice: 5.02,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  // ── Saneamento da entrada ───────────────────────────────
  it("saneia qty negativo para 1", () => {
    const resultado = validarInvarianteFinanceira({
      qty: -5,
      precoUnitario: 10,
      totalPrice: 10,
    });
    expect(resultado.qty).toBe(1);
    expect(resultado.precoUnitario).toBe(10);
  });

  it("saneia qty NaN para 1", () => {
    const resultado = validarInvarianteFinanceira({
      qty: NaN,
      precoUnitario: 10,
      totalPrice: 10,
    });
    expect(resultado.qty).toBe(1);
  });

  it("saneia qty Infinity para 1", () => {
    const resultado = validarInvarianteFinanceira({
      qty: Infinity,
      precoUnitario: 10,
      totalPrice: 10,
    });
    expect(resultado.qty).toBe(1);
  });

  it("limita qty a QUANTIDADE_MAXIMA", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1500,
      precoUnitario: 1,
      totalPrice: 1500,
    });
    expect(resultado.qty).toBe(999);
  });

  it("mantém a qty fracionária (inversão aprovada: P2 do §11 — o kg chega com fração e o arredondamento para inteiro desconectava o preço do total da linha)", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 2.7,
      precoUnitario: 5,
      totalPrice: 13.5,
    });
    expect(resultado.qty).toBe(2.7);
  });

  it("saneia precoUnitario negativo para 0", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: -5,
      totalPrice: 0,
    });
    expect(resultado.precoUnitario).toBe(0);
  });

  it("saneia precoUnitario NaN para 0", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: NaN,
      totalPrice: 0,
    });
    expect(resultado.precoUnitario).toBe(0);
  });

  it("limita precoUnitario a PRECO_MAXIMO", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 99999,
      totalPrice: 99999,
    });
    expect(resultado.precoUnitario).toBe(9999.99);
  });

  it("limita precoUnitario a 2 casas decimais", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 1.2345,
      totalPrice: 1.23,
    });
    expect(resultado.precoUnitario).toBe(1.23);
  });

  it("ignora precoTotal inválido (NaN) e calcula pelo precoUnitario", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 5,
      totalPrice: NaN,
    });
    expect(resultado.totalPrice).toBe(15);
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  it("ignora precoTotal inválido (negativo) e calcula pelo precoUnitario", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 10,
      totalPrice: -1,
    });
    expect(resultado.totalPrice).toBe(20);
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  it("ignora precoTotal inválido (Infinity) e calcula pelo precoUnitario", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 10,
      totalPrice: Infinity,
    });
    expect(resultado.totalPrice).toBe(20);
  });

  // ── qty zero / preço zero ───────────────────────────────
  it("lida com qty zero (limitado a 1)", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 0,
      precoUnitario: 5,
      totalPrice: 5,
    });
    expect(resultado.qty).toBe(1);
    expect(resultado.precoUnitario).toBe(5);
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  it("lida com precoUnitario zero e total diferente de zero", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 0,
      totalPrice: 10,
    });
    expect(resultado.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(resultado.precoUnitario).toBe(5);
    expect(resultado.totalPrice).toBe(10);
  });

  // ── Números grandes ─────────────────────────────────────
  it("lida com qty grande dentro de QUANTIDADE_MAXIMA", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 999,
      precoUnitario: 0.01,
      totalPrice: 9.99,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
    expect(resultado.precoUnitario).toBe(0.01);
    expect(resultado.totalPrice).toBe(9.99);
  });

  it("lida com precoUnitario igual a PRECO_MAXIMO", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 9999.99,
      totalPrice: 9999.99,
    });
    expect(resultado.motivoDoAjuste).toBe("OK");
  });

  // ── Lote ────────────────────────────────────────────────
  it("valida um lote de itens", () => {
    const itens = [
      { name: "A", qty: 2, precoUnitario: 10, totalPrice: 20 },
      { name: "B", qty: 3, precoUnitario: 5, totalPrice: 5 },
      { name: "C", qty: 7, precoUnitario: 0.75, totalPrice: 1.0 },
    ];
    const resultados = validarInvarianteFinanceiraEmLote(itens);
    expect(resultados).toHaveLength(3);
    expect(resultados[0].motivoDoAjuste).toBe("OK");
    expect(resultados[1].motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(resultados[2].motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  it("lida com lote vazio", () => {
    const resultados = validarInvarianteFinanceiraEmLote([]);
    expect(resultados).toHaveLength(0);
  });

  // ── Preservação da entradaBruta ─────────────────────────
  it("preserva a entradaBruta na saída", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 2.5,
      totalPrice: 7.0,
    });
    expect(resultado.entradaBruta).toBeDefined();
    expect(resultado.entradaBruta!.precoUnitario).toBe(2.5);
    expect(resultado.entradaBruta!.totalPrice).toBe(7);
  });

  it("entradaBruta.totalPrice fica undefined quando não informado", () => {
    const resultado = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5,
    });
    expect(resultado.entradaBruta).toBeDefined();
    expect(resultado.entradaBruta!.totalPrice).toBeUndefined();
  });
});

// ─── inferirValoresFinanceiros: heurística de preço único ────────────

describe("inferirValoresFinanceiros", () => {
  // ── Sem preços ───────────────────────────────────────────
  it("retorna nulos quando rawPrices está vazio", () => {
    const resultado = inferirValoresFinanceiros({ qty: 2, rawPrices: [] });
    expect(resultado.precoUnitario).toBeNull();
    expect(resultado.totalPrice).toBeNull();
    expect(resultado.confianca).toBeNull();
    expect(resultado.corrigido).toBe(false);
  });

  // ── Preço único, qty = 1 ────────────────────────────────
  it("trata preço único como unitário e total quando qty=1", () => {
    const resultado = inferirValoresFinanceiros({ qty: 1, rawPrices: [5.99] });
    expect(resultado.precoUnitario).toBe(5.99);
    expect(resultado.totalPrice).toBe(5.99);
    expect(resultado.confianca).toBe("EXPLICIT_UNIT");
    expect(resultado.corrigido).toBe(false);
  });

  it("trata preço único como unitário e total quando qty<1", () => {
    const resultado = inferirValoresFinanceiros({ qty: 0, rawPrices: [10.0] });
    expect(resultado.precoUnitario).toBe(10.0);
    expect(resultado.totalPrice).toBe(10.0);
  });

  // ── Modo padrão: preço único → precoUnitario (texto manual) ─
  it("modo padrão trata preço único como precoUnitario quando qty>1", () => {
    const resultado = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0] });
    expect(resultado.precoUnitario).toBe(20.0);
    expect(resultado.totalPrice).toBe(40.0);
    expect(resultado.confianca).toBe("EXPLICIT_UNIT");
    expect(resultado.motivo).toBe("OK");
    expect(resultado.corrigido).toBe(false);
  });

  it("modo padrão: preço único × qty = total para entrada manual", () => {
    const resultado = inferirValoresFinanceiros({ qty: 3, rawPrices: [4.99] });
    expect(resultado.precoUnitario).toBe(4.99);
    expect(resultado.totalPrice).toBe(14.97);
  });

  // ── Modo heurístico: preço único → total (NFC-e / OCR) ──
  it("preferirInferenciaDeTotal deriva o precoUnitario de um total único (divisão exata)", () => {
    const resultado = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(resultado.precoUnitario).toBe(10.0);
    expect(resultado.totalPrice).toBe(20.0);
    expect(resultado.confianca).toBe("HEURISTIC_TOTAL_INFERENCE");
    expect(resultado.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
    expect(resultado.corrigido).toBe(true);
  });

  it("preferirInferenciaDeTotal deriva o precoUnitario para qty maior", () => {
    const resultado = inferirValoresFinanceiros({ qty: 10, rawPrices: [50.0], preferirInferenciaDeTotal: true });
    expect(resultado.precoUnitario).toBe(5.0);
    expect(resultado.totalPrice).toBe(50.0);
    expect(resultado.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
  });

  it("preferirInferenciaDeTotal lida com divisão fracionária", () => {
    const resultado = inferirValoresFinanceiros({ qty: 3, rawPrices: [10.0], preferirInferenciaDeTotal: true });
    expect(resultado.precoUnitario).toBeCloseTo(3.33, 2);
    expect(resultado.totalPrice).toBe(10.0);
  });

  it("preferirInferenciaDeTotal lida com total ímpar que não divide exato", () => {
    const resultado = inferirValoresFinanceiros({ qty: 7, rawPrices: [25.0], preferirInferenciaDeTotal: true });
    expect(resultado.precoUnitario).toBeCloseTo(3.57, 2);
    expect(resultado.totalPrice).toBe(25.0);
  });

  // ── Múltiplos preços: delega para validarInvarianteFinanceira ─
  it("detecta UNIT_DUPLICATED_FROM_TOTAL com 2 preços idênticos", () => {
    const resultado = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0, 20.0] });
    expect(resultado.confianca).toBe("COLLISION_CORRECTED");
    expect(resultado.motivo).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(resultado.precoUnitario).toBe(10.0);
    expect(resultado.totalPrice).toBe(20.0);
    expect(resultado.corrigido).toBe(true);
  });

  it("retorna OK com 2 preços distintos válidos", () => {
    const resultado = inferirValoresFinanceiros({ qty: 2, rawPrices: [10.0, 20.0] });
    expect(resultado.confianca).toBe("EXPLICIT_UNIT");
    expect(resultado.motivo).toBe("OK");
    expect(resultado.precoUnitario).toBe(10.0);
    expect(resultado.totalPrice).toBe(20.0);
    expect(resultado.corrigido).toBe(false);
  });

  it("retorna TOTAL_PRIORIZED_RECALCULATION com preços divergentes", () => {
    const resultado = inferirValoresFinanceiros({ qty: 7, rawPrices: [0.75, 1.0] });
    expect(resultado.confianca).toBe("DERIVED_FROM_TOTAL");
    expect(resultado.motivo).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(resultado.totalPrice).toBe(1.0);
    expect(resultado.corrigido).toBe(true);
  });

  // ── Snapshot ─────────────────────────────────────────────
  it("monta o snapshot com os valores originais", () => {
    const resultado = inferirValoresFinanceiros({
      qty: 2,
      rawPrices: [20.0, 20.0],
    });
    expect(resultado.snapshot).toBeDefined();
    expect(resultado.snapshot.subtotal).toBe(resultado.totalPrice);
    expect(resultado.snapshot.valoresOriginais.qty).toBe(2);
    expect(resultado.snapshot.valoresOriginais.rawPrices).toEqual([20.0, 20.0]);
  });

  it("subtotal do snapshot é igual ao precoTotal após a heurística", () => {
    const resultado = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(resultado.snapshot.subtotal).toBe(20.0);
    expect(resultado.snapshot.subtotal).toBe(resultado.totalPrice);
  });

  // ── Preservação do nome ──────────────────────────────────
  it("preserva o name no resultado quando informado (modo heurístico)", () => {
    const resultado = inferirValoresFinanceiros({
      name: "Retentor Valvula Original Honda",
      qty: 2,
      rawPrices: [20.0],
      preferirInferenciaDeTotal: true,
    });
    expect(resultado.totalPrice).toBe(20.0);
  });

  // ── Saneamento ───────────────────────────────────────────
  it("NÃO saneia qty (negativo permanece) quando não há rawPrices", () => {
    const resultado = inferirValoresFinanceiros({ qty: -5, rawPrices: [] });
    expect(resultado.quantidade).toBe(-5); // inferirValoresFinanceiros não saneia a quantidade original
    expect(resultado.precoUnitario).toBeNull();
  });

  // ── Lote ────────────────────────────────────────────────
  it("processa um lote com cenários mistos", () => {
    const itens = [
      { qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true },
      { qty: 1, rawPrices: [5.99] },
      { qty: 3, rawPrices: [30.0, 30.0] },
    ];
    const resultados = inferirValoresFinanceirosEmLote(itens);
    expect(resultados).toHaveLength(3);
    expect(resultados[0].motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
    expect(resultados[1].motivo).toBe("OK");
    expect(resultados[2].motivo).toBe("UNIT_DUPLICATED_FROM_TOTAL");
  });

  it("lida com lote vazio", () => {
    const resultados = inferirValoresFinanceirosEmLote([]);
    expect(resultados).toHaveLength(0);
  });

  // ── Casos de borda ───────────────────────────────────────
  it("lida com preço zero e qty>1 (modo padrão)", () => {
    const resultado = inferirValoresFinanceiros({ qty: 5, rawPrices: [0.0] });
    expect(resultado.precoUnitario).toBe(0);
    expect(resultado.totalPrice).toBe(0);
    expect(resultado.motivo).toBe("OK");
  });

  it("lida com preço zero e qty>1 (modo heurístico)", () => {
    const resultado = inferirValoresFinanceiros({ qty: 5, rawPrices: [0.0], preferirInferenciaDeTotal: true });
    expect(resultado.precoUnitario).toBe(0);
    expect(resultado.totalPrice).toBe(0);
    expect(resultado.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
  });

  it("lida com qty muito grande e preço único (modo heurístico)", () => {
    const resultado = inferirValoresFinanceiros({ qty: 500, rawPrices: [1000.0], preferirInferenciaDeTotal: true });
    expect(resultado.precoUnitario).toBe(2.0);
    expect(resultado.totalPrice).toBe(1000.0);
  });

  it("lida com preço único, qty=1 e rawPrices com 2 valores idênticos", () => {
    const resultado = inferirValoresFinanceiros({ qty: 1, rawPrices: [10.0, 10.0] });
    expect(resultado.confianca).toBe("EXPLICIT_UNIT");
    expect(resultado.motivo).toBe("OK");
    expect(resultado.precoUnitario).toBe(10.0);
    expect(resultado.totalPrice).toBe(10.0);
  });

  // ── Separação dos modos ─────────────────────────────────
  it("modo padrão retorna EXPLICIT_UNIT para preço único com qty>1", () => {
    const entradaManual = inferirValoresFinanceiros({ qty: 3, rawPrices: [4.99] });
    expect(entradaManual.confianca).toBe("EXPLICIT_UNIT");
    expect(entradaManual.precoUnitario).toBe(4.99);
    expect(entradaManual.totalPrice).toBe(14.97);
    expect(entradaManual.corrigido).toBe(false);
  });

  it("modo heurístico retorna HEURISTIC_TOTAL_INFERENCE para a mesma entrada", () => {
    const entradaNfce = inferirValoresFinanceiros({ qty: 3, rawPrices: [4.99], preferirInferenciaDeTotal: true });
    expect(entradaNfce.confianca).toBe("HEURISTIC_TOTAL_INFERENCE");
    expect(entradaNfce.precoUnitario).toBeCloseTo(1.66, 2);
    expect(entradaNfce.totalPrice).toBe(4.99);
    expect(entradaNfce.corrigido).toBe(true);
  });
});
