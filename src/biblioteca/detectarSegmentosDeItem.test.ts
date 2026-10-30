import { describe, it, expect } from "vitest";
import { detectarSegmentosDeItem } from "./detectarSegmentosDeItem";

describe("detectarSegmentosDeItem - entrada vazia ou invalida", () => {
  it("nao devolve nada para string vazia", () => {
    const result = detectarSegmentosDeItem("");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
    expect(result.items).toEqual([]);
  });

  it("nao devolve nada para apenas espacos", () => {
    const result = detectarSegmentosDeItem("   ");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("nao devolve nada para nulo ou indefinido", () => {
    expect(detectarSegmentosDeItem(null as unknown as string).isMulti).toBe(false);
    expect(detectarSegmentosDeItem(undefined as unknown as string).isMulti).toBe(false);
  });
});

describe("detectarSegmentosDeItem - item unico (sem falso positivo)", () => {
  it("trata item simples como unico", () => {
    const result = detectarSegmentosDeItem("tomate");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata item com quantidade como unico", () => {
    const result = detectarSegmentosDeItem("tomate 3");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata item com preco como unico", () => {
    const result = detectarSegmentosDeItem("arroz 4,99");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata item com unidade tecnica como unico", () => {
    const result = detectarSegmentosDeItem("leite 1L");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata nome de marca com numero como unico (Café 3 Corações)", () => {
    const result = detectarSegmentosDeItem("café 3 corações");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata o padrao '2 em 1' como unico", () => {
    const result = detectarSegmentosDeItem("shampoo 2 em 1");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata item com peso como unico", () => {
    const result = detectarSegmentosDeItem("sabão em pó 500g");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });

  it("trata 'xbox 360' como unico (numero maior que 200)", () => {
    const result = detectarSegmentosDeItem("xbox 360");
    expect(result.isMulti).toBe(false);
    expect(result.confidence).toBe("none");
  });
});

describe("detectarSegmentosDeItem - entrada de varias linhas", () => {
  it("detecta varios itens em lista separada por linha", () => {
    const result = detectarSegmentosDeItem("arroz\nfeijão\nóleo");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[2].parsed.name).toBe("óleo");
  });

  it("detecta varios itens com quantidades separadas por linha", () => {
    const result = detectarSegmentosDeItem("arroz 2\nfeijão 3\nóleo 1");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.qty).toBe(2);
    expect(result.items[1].parsed.qty).toBe(3);
    expect(result.items[2].parsed.qty).toBe(1);
  });

  it("detecta varios itens com precos separados por linha", () => {
    const result = detectarSegmentosDeItem("arroz 4,99\nfeijão 6,50\nóleo 8,90");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.price).toBe(6.50);
    expect(result.items[2].parsed.price).toBe(8.90);
  });
});

describe("detectarSegmentosDeItem - segmentacao por preco (linha unica)", () => {
  it("separa dois itens com precos na mesma linha", () => {
    const result = detectarSegmentosDeItem("arroz 3 4,99 macarrão 2 5,50");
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

  it("separa tres itens com precos na mesma linha", () => {
    const result = detectarSegmentosDeItem("arroz 4,99 feijão 6,50 óleo 8,90");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(3);
  });

  it("trata o prefixo R$ nos precos", () => {
    const result = detectarSegmentosDeItem("arroz R$4,99 macarrão R$5,50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.price).toBe(5.50);
  });

  it("trata ponto como separador decimal nos precos", () => {
    const result = detectarSegmentosDeItem("arroz 4.99 macarrão 5.50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.price).toBe(4.99);
    expect(result.items[1].parsed.price).toBe(5.50);
  });

  it("trata formatos de preco misturados", () => {
    const result = detectarSegmentosDeItem("arroz 4,99 macarrão R$5.50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
  });
});

describe("detectarSegmentosDeItem - segmentacao por ponto e virgula", () => {
  it("separa itens separados por ponto e virgula", () => {
    const result = detectarSegmentosDeItem("arroz 3; feijão 2; óleo 1");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("medium");
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[2].parsed.name).toBe("óleo");
  });

  it("separa itens com barra como delimitador", () => {
    const result = detectarSegmentosDeItem("arroz 3 | feijão 2 | óleo 1");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("medium");
    expect(result.items.length).toBe(3);
  });

  it("trata ponto e virgula com precos", () => {
    const result = detectarSegmentosDeItem("arroz 4,99; feijão 6,50; óleo 8,90");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
  });
});

describe("detectarSegmentosDeItem - listas reais no estilo WhatsApp", () => {
  it("trata lista de compras tipica do WhatsApp", () => {
    const result = detectarSegmentosDeItem("arroz 2 12,90 feijão 1 8,50 óleo de soja 3 7,99");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(3);
  });

  it("trata lista do WhatsApp misturada, com e sem precos", () => {
    const result = detectarSegmentosDeItem("arroz 3 4,99 feijão 2 6,50 leite");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(3);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[2].parsed.name).toBe("leite");
  });

  it("preserva o ultimo item depois do preco final (sem perder resto)", () => {
    const result = detectarSegmentosDeItem("arroz 4,99 feijão 6,50 leite 2");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(3);
    expect(result.items[2].parsed.name).toBe("leite");
    expect(result.items[2].parsed.qty).toBe(2);
  });

  it("trata tokens colados: arroz3 4,99 feijão5und 6,50", () => {
    const result = detectarSegmentosDeItem("arroz3 4,99 feijão5und 6,50");
    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBe(2);
    expect(result.items[0].parsed.name).toBe("arroz");
    expect(result.items[0].parsed.qty).toBe(3);
    expect(result.items[1].parsed.name).toBe("feijão");
    expect(result.items[1].parsed.qty).toBe(5);
  });

  it("trata lista com caixas de selecao removidas", () => {
    const result = detectarSegmentosDeItem("[x] arroz 4,99 [ ] feijão 6,50");
    expect(result.isMulti).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.items.length).toBe(2);
  });
});

describe("detectarSegmentosDeItem - casos de borda", () => {
  it("nao separa com um unico preco", () => {
    const result = detectarSegmentosDeItem("arroz premium 4,99");
    expect(result.isMulti).toBe(false);
  });

  it("nao separa quando apenas um segmento é interpretavel", () => {
    const result = detectarSegmentosDeItem("arroz 4,99 123");
    expect(result.isMulti).toBe(false);
  });

  it("trata nome de item muito longo", () => {
    const result = detectarSegmentosDeItem("detergente ype neutro concentrado 500ml");
    expect(result.isMulti).toBe(false);
  });

  it("trata porcentagem no nome", () => {
    const result = detectarSegmentosDeItem("água oxigenada 10 volumes");
    expect(result.isMulti).toBe(false);
  });
});

describe("detectarSegmentosDeItem - desempenho", () => {
  // Limite generoso + aquecimento: a operação custa microssegundos, então o
  // objetivo é pegar regressão de ordem de grandeza (segundos), não variância
  // de máquina. 250ms já era ~250x a folga e ainda assim apertado para um
  // runner de CI lento; 1500ms mantém o mesmo poder de detecção sem flakear.
  const LIMITE_MS = 1500;

  it("processa lista longa de varias linhas rapido", () => {
    const lines = Array(50).fill(0).map((_, i) => `arroz${i} ${i + 1}`).join("\n");
    detectarSegmentosDeItem(lines); // aquecimento (JIT)
    const start = performance.now();
    const result = detectarSegmentosDeItem(lines);
    const end = performance.now();

    expect(result.isMulti).toBe(true);
    expect(result.items.length).toBeGreaterThanOrEqual(48);
    expect(end - start).toBeLessThan(LIMITE_MS);
  });

  it("processa lista longa de precos em linha unica rapido", () => {
    const items = Array(20).fill(0).map((_, i) => `item${i} ${(i + 1) * 1.50}`).join(" ");
    detectarSegmentosDeItem(items); // aquecimento (JIT)
    const start = performance.now();
    const result = detectarSegmentosDeItem(items);
    const end = performance.now();

    expect(result.isMulti).toBe(true);
    expect(end - start).toBeLessThan(LIMITE_MS);
  });
});
