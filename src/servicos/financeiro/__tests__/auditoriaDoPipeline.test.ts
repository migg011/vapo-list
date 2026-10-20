import { describe, it, expect } from "vitest";
import { validarInvarianteFinanceira } from "../invariantes";

// ─── Auditoria do pipeline: propagação de obsoleto, spread, imutabilidade do subtotal ───

describe("Auditoria do pipeline financeiro — propagação de obsoleto", () => {
  // Simula o cenário exato: "RETENTOR DE VALVULA ORIGINAL HONDA 2 20,00 20,00"
  it("detecta colisão do parser quando precoUnitario == precoTotal com qty > 1", () => {
    // Simula a saída do parser: os dois preços são 20.00 (duplicados)
    const precosBrutos = [20.0, 20.0];
    const qty = 2;

    // O preço extraído seria 20.00 (último preço lido)
    const precoExtraido = precosBrutos[precosBrutos.length - 1];

    // Antes da correção: sem invariante → precoUnitario = 20.00, total calculado = 40.00
    const totalErrado = precoExtraido * qty; // 40.00
    expect(totalErrado).toBe(40.0);

    // Depois da correção: invariante com precosBrutos[0] como suposição de preço unitário,
    // precosBrutos[1] como suposição de preço total
    const suposicaoDePrecoUnitario = precosBrutos[0];
    const suposicaoDePrecoTotal = precosBrutos[precosBrutos.length - 1];
    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: suposicaoDePrecoUnitario,
      totalPrice: suposicaoDePrecoTotal,
    });

    // A invariante detecta qty>1 && precoUnitario≈totalPrice
    expect(invariante.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(invariante.precoUnitario).toBe(10.0); // corrigido: 20.00 / 2
    expect(invariante.totalPrice).toBe(20.0); // ancorado: total original

    // O subtotal DEVE igualar o precoTotal após a correção
    const subtotalRecalculado = invariante.precoUnitario * invariante.qty;
    expect(Math.abs(subtotalRecalculado - invariante.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("trata linha com 2 preços normais corretamente (unitário != total)", () => {
    const precosBrutos = [10.0, 20.0]; // unitário=10, total=20
    const qty = 2;

    const suposicaoDePrecoUnitario = precosBrutos[0];
    const suposicaoDePrecoTotal = precosBrutos[precosBrutos.length - 1];
    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: suposicaoDePrecoUnitario,
      totalPrice: suposicaoDePrecoTotal,
    });

    // 2 × 10 = 20 → invariante vale
    expect(invariante.motivoDoAjuste).toBe("OK");
    expect(invariante.precoUnitario).toBe(10.0);
    expect(invariante.totalPrice).toBe(20.0);

    // Asserção da invariante de subtotal
    const subtotal = invariante.precoUnitario * invariante.qty;
    expect(Math.abs(subtotal - invariante.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("trata linha de preço único (sem precosBrutos)", () => {
    // Só um preço extraído — detecção de duplicata impossível
    const preco = 5.99;
    const qty = 3;

    // Sem precoTotal, a invariante calcula o total = qty × precoUnitario
    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: preco,
    });

    expect(invariante.motivoDoAjuste).toBe("OK");
    expect(invariante.precoUnitario).toBe(5.99);
    expect(invariante.totalPrice).toBe(17.97); // 3 × 5.99

    // Invariante de subtotal
    expect(Math.abs(invariante.precoUnitario * invariante.qty - invariante.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("subtotal é imutável após a correção da invariante", () => {
    // Depois da invariante, os cálculos seguintes DEVEM usar os valores corrigidos
    const precosBrutos = [20.0, 20.0];
    const qty = 2;

    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: precosBrutos[0],
      totalPrice: precosBrutos[precosBrutos.length - 1],
    });

    // Alguém tenta recalcul com o precoUnitario ANTIGO (obsoleto)
    const subtotalObsoleto = 20.0 * 2; // 40 — errado!
    const subtotalCorreto = invariante.precoUnitario * invariante.qty; // 20 — certo

    expect(subtotalCorreto).not.toBe(subtotalObsoleto);
    expect(subtotalCorreto).toBe(invariante.totalPrice);
    expect(Math.abs(subtotalObsoleto - invariante.totalPrice)).toBeGreaterThan(0.01);
  });

  it("spread de objeto NÃO preserva preço obsoleto", () => {
    // Simula: const itemNovo = { ...itemAntigo, preco: precoCorrigido }
    const itemObsoleto = { name: "Retentor", qty: 2, price: 20.0 };

    const invariante = validarInvarianteFinanceira({
      qty: itemObsoleto.qty,
      precoUnitario: itemObsoleto.price,
      totalPrice: itemObsoleto.price, // mesmo valor = duplicação
    });

    // Padrão de spread correto
    const itemCorrigido = {
      ...itemObsoleto,
      price: invariante.precoUnitario,
      totalPrice: invariante.totalPrice,
    };

    expect(itemCorrigido.price).toBe(10.0);
    expect(itemCorrigido.totalPrice).toBe(20.0);

    // Spread com valor obsoleto (o padrão ERRADO — não pode acontecer)
    const spreadObsoleto = { ...itemObsoleto, totalPrice: invariante.totalPrice };
    // spreadObsoleto.price continua 20.0 — se alguém usar preco*qty, terá 40
    const subtotalObsoleto = spreadObsoleto.price * spreadObsoleto.qty;
    expect(subtotalObsoleto).toBe(40.0); // errado

    // Spread correto: o preço é atualizado
    const subtotalAtual = itemCorrigido.price * itemCorrigido.qty;
    expect(subtotalAtual).toBe(20.0); // certo
  });

  it("dois preços idênticos com qty=1 NÃO são duplicação", () => {
    const precosBrutos = [5.0, 5.0]; // dois preços, mesmo valor
    const qty = 1;

    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: precosBrutos[0],
      totalPrice: precosBrutos[precosBrutos.length - 1],
    });

    // qty=1, então a regra UNIT_DUPLICATED não dispara
    expect(invariante.motivoDoAjuste).toBe("OK");
    expect(invariante.precoUnitario).toBe(5.0);
  });

  it("colisão de OCR: 3 preços idênticos com qty=3", () => {
    const precosBrutos = [15.0, 15.0, 15.0]; // 3 preços, todos iguais
    const qty = 3;

    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: precosBrutos[precosBrutos.length - 2], // penúltimo = 15
      totalPrice: precosBrutos[precosBrutos.length - 1], // último = 15
    });

    expect(invariante.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(invariante.precoUnitario).toBe(5.0); // 15/3
    expect(invariante.totalPrice).toBe(15.0);

    // Imutabilidade do subtotal
    expect(invariante.precoUnitario * invariante.qty).toBe(invariante.totalPrice);
  });

  it("TOTAL_PRIORIZED_RECALCULATION: preço unitário não bate com qty × total", () => {
    const precosBrutos = [0.75, 1.0]; // unitário=0.75, total=1.0 mas qty=7
    const qty = 7;

    const invariante = validarInvarianteFinanceira({
      qty,
      precoUnitario: precosBrutos[0],
      totalPrice: precosBrutos[precosBrutos.length - 1],
    });

    // 7 × 0.75 = 5.25 ≠ 1.00 → divergência
    expect(invariante.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(invariante.precoUnitario).toBeCloseTo(0.14, 2);
    expect(invariante.totalPrice).toBe(1.0);

    // Estabilidade do subtotal: o precoUnitario corrigido pode não multiplicar
    // de volta exatamente por causa do arredondamento em 2 casas, mas o
    // precoTotal permanece a autoridade
    expect(invariante.totalPrice).toBe(1.0);
    expect(invariante.precoUnitario).toBeCloseTo(0.14, 2);
  });

  it("payload do Firestore NÃO pode conter campos financeiros obsoletos", () => {
    // Simula a criação do documento no Firestore após a correção da invariante
    const invariante = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 20.0,
      totalPrice: 20.0,
    });

    // Payload enviado ao Firestore
    const payloadDoFirestore = {
      qty: invariante.qty,
      price: invariante.precoUnitario,
      totalPrice: invariante.totalPrice,
    };

    // O payload não pode carregar valores antigos
    expect(payloadDoFirestore.price).toBe(10.0);
    expect(payloadDoFirestore.totalPrice).toBe(20.0);

    // Invariante: precoTotal DEVE igualar qty × price (dentro do EPSILON)
    const recalculado = payloadDoFirestore.qty * payloadDoFirestore.price;
    expect(Math.abs(recalculado - payloadDoFirestore.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  it("tentativas repetidas de recálculo sempre produzem o mesmo precoTotal", () => {
    // Verifica que chamar a invariante várias vezes dá o mesmo resultado
    const qty = 2;
    const precoUnitario = 20.0;
    const totalPrice = 20.0;

    const resultados = Array.from({ length: 5 }, () =>
      validarInvarianteFinanceira({ qty, precoUnitario, totalPrice }),
    );

    resultados.forEach((resultado) => {
      expect(resultado.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
      expect(resultado.precoUnitario).toBe(10.0);
      expect(resultado.totalPrice).toBe(20.0);
      expect(Math.abs(resultado.precoUnitario * resultado.qty - resultado.totalPrice)).toBeLessThanOrEqual(0.01);
    });
  });

  it("integração da invariante no importador em lote (simulado)", () => {
    // Simula o fluxo exato do handleBulkImportItem no AplicacaoDeCompras.tsx
    const item = {
      name: "retentor de valvula original honda",
      qty: 2,
      price: 20.0, // extraído como último preço
      precosBrutos: [20.0, 20.0],
    };

    // Passo 1: validação de limites do item
    // (ignorado no teste — presume-se válido)

    // Passo 2: detecção via precosBrutos
    let precoFinal: number | undefined = item.price;
    let quantidadeFinal = item.qty;
    let precoTotal: number | null = null;

    if (item.price !== undefined && item.precosBrutos && item.precosBrutos.length >= 2) {
      const indiceFinal = item.precosBrutos.length - 1;
      const suposicaoDePrecoUnitario = item.precosBrutos[indiceFinal - 1];
      const suposicaoDePrecoTotal = item.precosBrutos[indiceFinal];
      const invariante = validarInvarianteFinanceira({
        name: item.name,
        qty: item.qty,
        precoUnitario: suposicaoDePrecoUnitario,
        totalPrice: suposicaoDePrecoTotal,
      });
      precoFinal = invariante.precoUnitario;
      quantidadeFinal = invariante.qty;
      precoTotal = invariante.totalPrice;
    }

    // Asserções
    expect(precoFinal).toBe(10.0);
    expect(quantidadeFinal).toBe(2);
    expect(precoTotal).toBe(20.0);

    // O subtotal final DEVE igualar o precoTotal
    expect(precoFinal! * quantidadeFinal).toBe(precoTotal);
  });

  it("importador em lote com linha normal de 2 preços (sem colisão)", () => {
    const item = {
      name: "coca-cola 2l",
      qty: 3,
      price: 15.0,
      precosBrutos: [5.0, 15.0], // unitário=5, total=15
    };

    let precoFinal = item.price;
    let precoTotal: number | null = null;

    if (item.price !== undefined && item.precosBrutos && item.precosBrutos.length >= 2) {
      const indiceFinal = item.precosBrutos.length - 1;
      const suposicaoDePrecoUnitario = item.precosBrutos[indiceFinal - 1];
      const suposicaoDePrecoTotal = item.precosBrutos[indiceFinal];
      const invariante = validarInvarianteFinanceira({
        name: item.name,
        qty: item.qty,
        precoUnitario: suposicaoDePrecoUnitario,
        totalPrice: suposicaoDePrecoTotal,
      });
      precoFinal = invariante.precoUnitario;
      precoTotal = invariante.totalPrice;
    }

    // 3 × 5 = 15 → invariante vale como OK
    expect(precoFinal).toBe(5.0);
    expect(precoTotal).toBe(15.0);
  });

  it("importador em lote com preço único (sem precosBrutos)", () => {
    const item = {
      name: "arroz",
      qty: 5,
      price: 25.0,
      precosBrutos: undefined,
    };

    const precoFinal = item.price;

    // O caminho da invariante não é acionado (sem precosBrutos)
    expect(precoFinal).toBe(25.0);
  });

  it("consistência de persistência: precoTotal gravado sobrevive ao ida-e-volta", () => {
    // Simula: correção da invariante → Firestore → releitura → exibição
    const invariante = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 30.0,
      totalPrice: 30.0, // mesmo valor, qty=3 → DUPLICADO
    });

    // Grava no Firestore
    const gravado = {
      qty: invariante.qty,
      price: invariante.precoUnitario,
      totalPrice: invariante.totalPrice,
    };

    // Relê do Firestore
    const lidoDoFirestore = { ...gravado };

    // Cálculo a jusante
    const subtotal = lidoDoFirestore.totalPrice ?? (lidoDoFirestore.price * lidoDoFirestore.qty);

    // Deve estar correto
    expect(subtotal).toBe(30.0);
    expect(gravado.price).toBe(10.0); // corrigido
    expect(gravado.totalPrice).toBe(30.0);
    expect(lidoDoFirestore.price * lidoDoFirestore.qty).toBe(30.0);
  });
});

// ─── Heurística SINGLE_PRICE_TREATED_AS_TOTAL ────
import { inferirValoresFinanceiros } from "../invariantes";

describe("Pipeline SINGLE_PRICE_TREATED_AS_TOTAL (preferirInferenciaDeTotal=true)", () => {
  // Cenário central: "Retentor Valvula Original Honda qtd 2 R$ 20,00"
  it("infere precoUnitario a partir de um total único quando qty>1", () => {
    const inferido = inferirValoresFinanceiros({
      name: "Retentor Valvula Original Honda",
      qty: 2,
      rawPrices: [20.0],
      preferirInferenciaDeTotal: true,
    });

    expect(inferido.totalPrice).toBe(20.0);
    expect(inferido.precoUnitario).toBe(10.0);
    expect(inferido.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
    expect(inferido.confianca).toBe("HEURISTIC_TOTAL_INFERENCE");
    expect(inferido.corrigido).toBe(true);

    const recalculado = inferido.quantidade * inferido.precoUnitario!;
    expect(Math.abs(recalculado - inferido.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  // Impede a inflação do "40": 20.00 × 2 → deve ser 20.00
  it("impede inflação: preço único tratado como total, não como unitário", () => {
    const calculoErrado = 20.0 * 2;
    const inferido = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(calculoErrado).toBe(40.0);
    expect(inferido.totalPrice).toBe(20.0);
  });

  it("lida com quantidade fracionária e preço único", () => {
    const inferido = inferirValoresFinanceiros({ qty: 3, rawPrices: [25.0], preferirInferenciaDeTotal: true });
    expect(inferido.precoUnitario).toBeCloseTo(8.33, 2);
    expect(inferido.totalPrice).toBe(25.0);
    expect(Math.abs(inferido.quantidade * inferido.precoUnitario! - inferido.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  it("lida com linha truncada por OCR e total único", () => {
    const inferido = inferirValoresFinanceiros({ qty: 5, rawPrices: [47.5], preferirInferenciaDeTotal: true });
    expect(inferido.precoUnitario).toBe(9.5);
    expect(inferido.totalPrice).toBe(47.5);
  });

  it("infere corretamente linhas compactas de autopeças", () => {
    const inferido = inferirValoresFinanceiros({
      name: "Retentor Crank",
      qty: 2,
      rawPrices: [45.0],
      preferirInferenciaDeTotal: true,
    });
    expect(inferido.precoUnitario).toBe(22.5);
    expect(inferido.totalPrice).toBe(45.0);
  });

  it("subtotal obsoleto é impedido ao usar precoTotal como autoridade", () => {
    const precoObsoleto = 20.0;
    const quantidadeObsoleta = 2;
    const subtotalObsoleto = precoObsoleto * quantidadeObsoleta;

    const inferido = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(subtotalObsoleto).toBe(40.0);
    expect(inferido.totalPrice).toBe(20.0);
  });

  it("o instantâneo financeiro é imutável após a inferência", () => {
    const inferido = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const snapshot = { ...inferido.snapshot };
    expect(snapshot.subtotal).toBe(inferido.totalPrice);
    expect(snapshot.precoUnitario).toBe(inferido.precoUnitario);
    expect(snapshot.totalPrice).toBe(inferido.totalPrice);
    expect(snapshot.corrigido).toBe(true);
    expect(snapshot.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
  });

  it("a persistência no Firestore preserva os campos financeiros corrigidos", () => {
    const inferido = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const payload = { qty: inferido.quantidade, price: inferido.precoUnitario, totalPrice: inferido.totalPrice };
    const lidoDoFirestore = { ...payload };
    const subtotal = lidoDoFirestore.totalPrice ?? lidoDoFirestore.price! * lidoDoFirestore.qty;
    expect(subtotal).toBe(20.0);
    expect(lidoDoFirestore.price).toBe(10.0);
    expect(lidoDoFirestore.qty).toBe(2);
  });

  it("nenhum preço obsoleto sobrevive ao spread de objeto após a inferência", () => {
    const itemAntigo = { name: "Test", qty: 2, price: 20.0 };
    const inferido = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const itemNovo = { ...itemAntigo, price: inferido.precoUnitario, totalPrice: inferido.totalPrice };
    expect(itemNovo.price).toBe(10.0);
    expect(itemNovo.totalPrice).toBe(20.0);

    const itemObsoleto = { ...itemAntigo, totalPrice: inferido.totalPrice };
    expect(itemObsoleto.price).toBe(20.0);
    expect(itemObsoleto.price! * itemObsoleto.qty).toBe(40.0);
    expect(itemNovo.price! * itemNovo.qty).toBe(20.0);
  });

  it("subtotal DEVE igualar precoTotal após a heurística", () => {
    const inferido = inferirValoresFinanceiros({ qty: 3, rawPrices: [15.0], preferirInferenciaDeTotal: true });
    expect(inferido.totalPrice).toBe(15.0);
    const subtotalRecalculado = inferido.quantidade * inferido.precoUnitario!;
    expect(Math.abs(subtotalRecalculado - inferido.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  it("impede a inflação do total do carrinho com múltiplos itens", () => {
    const itens = [
      { qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true },
      { qty: 1, rawPrices: [5.99] },
      { qty: 3, rawPrices: [30.0, 30.0] },
    ];
    const resultados = itens.map((entrada) => inferirValoresFinanceiros(entrada));
    const totalCorretoDoCarrinho = resultados.reduce((soma, resultado) => soma + resultado.totalPrice!, 0);
    expect(totalCorretoDoCarrinho).toBe(20 + 5.99 + 30);
  });

  it("enriquecimento semântico preserva os valores financeiros corrigidos", () => {
    const inferido = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const enriquecido = { ...inferido, semantico: { source: "heuristic", confianca: 0.9 } };
    expect(enriquecido.totalPrice).toBe(20.0);
    expect(enriquecido.precoUnitario).toBe(10.0);
  });
});
