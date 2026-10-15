import { describe, it, expect } from "vitest";
import { detectItemSegments } from "./detectItemSegments";

describe("detectItemSegments - Empty/Invalid Input", () => {
  it("returns none for empty string", () => {
    const result = detectItemSegments("");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
    expect(result.items).toEqual([]);
  });

  it("returns none for whitespace-only", () => {
    const result = detectItemSegments("   ");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("returns none for null/undefined", () => {
    expect(detectItemSegments(null as unknown as string).isMulti).toBe(false);
    expect(detectItemSegments(undefined as unknown as string).isMulti).toBe(false);
  });
});

describe("detectItemSegments - Single Item (no false positives)", () => {
  it("treats simple item as single", () => {
    const result = detectItemSegments("tomate");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats item with quantity as single", () => {
    const result = detectItemSegments("tomate 3");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats item with price as single", () => {
    const result = detectItemSegments("arroz 4,99");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats item with technical unit as single", () => {
    const result = detectItemSegments("leite 1L");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats brand name with number as single (Café 3 Corações)", () => {
    const result = detectItemSegments("café 3 corações");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats '2 em 1' pattern as single", () => {
    const result = detectItemSegments("shampoo 2 em 1");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats item with weight as single", () => {
    const result = detectItemSegments("sabão em pó 500g");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("treats 'xbox 360' as single (number > 200)", () => {
    const result = detectItemSegments("xbox 360");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });
});

describe("detectItemSegments - Multi-line input", () => {
  it("detects multi-item from newline-separated list", () => {
    const result = detectItemSegments("arroz\nfeijão\nóleo");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[2].parsed.name).toBe("óleo");
  });

  it("detects multi-item with quantities from newlines", () => {
    const result = detectItemSegments("arroz 2\nfeijão 3\nóleo 1");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.qty).toBe(2);
    expect(result.items[1].parsed.qty).toBe(3);
    expect(result.items[2].parsed.qty).toBe(1);
  });

  it("detects multi-item with prices from newlines", () => {
    const result = detectItemSegments("arroz 4,99\nfeijão 6,50\nóleo 8,90");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.price).toBe(6.50);
    expect(result.items[2].parsed.price).toBe(8.90);
  });
});

describe("detectItemSegments - Price-based segmentation (single line)", () => {
  it("splits two items with prices on same line", () => {
    const result = detectItemSegments("arroz 3 4,99 macarrão 2 5,50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[0].parsed.qty).toBe(3);
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.name).toBe("macarrão");
    expect(result.items[1].parsed.qty).toBe(2);
    expect(result.items[1].parsed.price).toBe(5.50);
  });

  it("splits three items with prices on same line", () => {
    const result = detectItemSegments("arroz 4,99 feijão 6,50 óleo 8,90");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(3);
  });

  it("handles R$ prefix in prices", () => {
    const result = detectItemSegments("arroz R$4,99 macarrão R$5,50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.price).toBe(5.50);
  });

  it("handles dot decimal separator in prices", () => {
    const result = detectItemSegments("arroz 4.99 macarrão 5.50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.price).toBe(5.50);
  });

  it("handles mixed price formats", () => {
    const result = detectItemSegments("arroz 4,99 macarrão R$5.50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
  });
});

describe("detectItemSegments - Semicolon-based segmentation", () => {
  it("sitems separated by semicolons", () => {
    const result = detectItemSegments("arroz 3; feijão 2; óleo 1");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("medium");
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[2].parsed.name).toBe("óleo");
  });

  it("splits items with pipe delimiter", () => {
    const result = detectItemSegments("arroz 3 | feijão 2 | óleo 1");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("medium");
    expect(result.items.length).toBe(3);
  });

  it("handles semicolons with prices", () => {
    const result = detectItemSegments("arroz 4,99; feijão 6,50; óleo 8,90");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
  });
});

describe("detectItemSegments - WhatsApp-style realistic lists", () => {
  it("handles typical WhatsApp shopping list", () => {
    const result = detectItemSegments("arroz 2 12,90 feijão 1 8,50 óleo de soja 3 7,99");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(3);
  });

  it("handles mixed WhatsApp list with and without prices", () => {
    const result = detectItemSegments("arroz 3 4,99 feijão 2 6,50 leite");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[2].parsed.name).toBe("leite");
  });

  it("preserves last item after final price (no remainder loss)", () => {
    const result = detectItemSegments("arroz 4,99 feijão 6,50 leite 2");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
    expect(result.items[2].parsed.name).toBe("leite");
    expect(result.items[2].parsed.qty).toBe(2);
  });

  it("handles composed glued tokens: arroz3 4,99 feijão5und 6,50", () => {
    const result = detectItemSegments("arroz3 4,99 feijão5und 6,50");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[0].parsed.qty).toBe(3);
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[1].parsed.qty).toBe(5);
  });

  it("handles list with checkboxes stripped", () => {
    const result = detectItemSegments("[x] arroz 4,99 [ ] feijão 6,50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
  });
});

describe("detectItemSegments - Edge cases", () => {
  it("does not split on single price", () => {
    const result = detectItemSegments("arroz premium 4,99");
    expect(result.isMulti).toBe(false);
  });

  it("does not split when only one segment parses", () => {
    const result = detectItemSegments("arroz 4,99 123");
    expect(result.isMulti).toBe(false);
  });

  it("handles very long single item name", () => {
    const result = detectItemSegments("detergente ype neutro concentrado 500ml");
    expect(result.isMulti).toBe(false);
  });

  it("handles percentage in name", () => {
    const result = detectItemSegments("água oxigenada 10 volumes");
    expect(result.isMulti).toBe(false);
  });
});

describe("detectItemSegments - Performance", () => {
  // Limite generoso (250ms) + aquecimento: o objetivo é pegar regressão de
  // complexidade (segundos), não variância de máquina em CI (flaky histórico).
  const LIMITE_MS = 250;

  it("processes long multi-line list quickly", () => {
    const lines = Array(50).fill(0).map((_, i) => `arroz${i} ${i + 1}`).join("\n");
    detectItemSegments(lines); // aquecimento (JIT)
    const start = performance.now();
    const result = detectItemSegments(lines);
    const end = performance.now();

    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBeGreaterThanOrEqual(48);
    expect(end - start).toBeLessThan(LIMITE_MS);
  });

  it("processes long single-line price list quickly", () => {
    const items = Array(20).fill(0).map((_, i) => `item${i} ${(i + 1) * 1.50}`).join(" ");
    detectItemSegments(items); // aquecimento (JIT)
    const start = performance.now();
    const result = detectItemSegments(items);
    const end = performance.now();

    expect(result.isMulti).toBe(true);
    expect(end - start).toBeLessThan(LIMITE_MS);
  });
});
