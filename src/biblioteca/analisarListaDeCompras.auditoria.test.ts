import { describe, it, expect } from 'vitest';
import { analisarLista } from './analisarListaDeCompras';

describe('Audit - Preço e Quantidade Heurística', () => {

  it('arroz 3 4,99 → nome=arroz qty=3 price=4.99', () => {
    const r = analisarLista("arroz 3 4,99");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].qty).toBe(3);
    expect(r.items[0].price).toBe(4.99);
  });

  it('frango 1kg 12,90 → nome=frango qty=1 price=12.90', () => {
    const r = analisarLista("frango 1kg 12,90");
    expect(r.items[0].name).toBe("frango");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(12.90);
  });

  it('álcool 70% → nome=álcool qty=1 (70% é especificação)', () => {
    const r = analisarLista("álcool 70%");
    expect(r.items[0].name).toBe("álcool");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBeUndefined();
  });

  it('tomate2 → nome=tomate qty=2', () => {
    const r = analisarLista("tomate2");
    expect(r.items[0].name).toBe("tomate");
    expect(r.items[0].qty).toBe(2);
  });

  it('coca 12 → nome=coca qty=12 price=undefined', () => {
    const r = analisarLista("coca 12");
    expect(r.items[0].name).toBe("coca");
    expect(r.items[0].qty).toBe(12);
    expect(r.items[0].price).toBeUndefined();
  });

  it('banana prata 6 13,49 → nome=banana prata qty=6 price=13.49', () => {
    const r = analisarLista("banana prata 6 13,49");
    expect(r.items[0].name).toBe("banana prata");
    expect(r.items[0].qty).toBe(6);
    expect(r.items[0].price).toBe(13.49);
  });

  it('amaciante 2l 18,90 → nome=amaciante qty=1 price=18.90 (2l é especificação)', () => {
    const r = analisarLista("amaciante 2l 18,90");
    expect(r.items[0].name).toBe("amaciante");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(18.90);
  });

  it('óleo 900ml → nome=óleo qty=1 (900ml é especificação)', () => {
    const r = analisarLista("óleo 900ml");
    expect(r.items[0].name).toBe("óleo");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBeUndefined();
  });

  it('nescau 1 14 → nescau qty=1 price=undefined (14 não é decimal, fica no nome)', () => {
    const r = analisarLista("nescau 1 14");
    expect(r.items[0].name).toBe("nescau 14");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBeUndefined();
  });

  it('sabão em pó 2kg 25,90 → sabão em pó qty=1 price=25.90 (2kg é especificação)', () => {
    const r = analisarLista("sabão em pó 2kg 25,90");
    expect(r.items[0].name).toBe("sabão em pó");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(25.90);
  });

  it('R$ prefixado: arroz 5 R$ 4,99', () => {
    const r = analisarLista("arroz 5 R$ 4,99");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].qty).toBe(5);
    expect(r.items[0].price).toBe(4.99);
  });

  it('preço com ponto: arroz 3 4.99', () => {
    const r = analisarLista("arroz 3 4.99");
    expect(r.items[0].price).toBe(4.99);
  });

  it('emoji + checkbox + preço', () => {
    const r = analisarLista("[x] 🍊 laranja 3 2,99");
    expect(r.items[0].name).toBe("laranja");
    expect(r.items[0].price).toBe(2.99);
  });

  it('linhas múltiplas: lista completa', () => {
    const input = "arroz 3 4,99\nmacarrão 2 5,50\ncoca 12\ndetergente 1 3,50";
    const r = analisarLista(input);
    expect(r.items).toHaveLength(4);
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].price).toBe(4.99);
    expect(r.items[2].name).toBe("coca");
    expect(r.items[2].price).toBeUndefined();
  });

  it('preço zero vírgula alguma coisa: agua 0,50', () => {
    const r = analisarLista("agua 0,50");
    expect(r.items[0].name).toBe("agua");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(0.50);
  });

  it('dois números sem decimal: nescau 1 14', () => {
    const r = analisarLista("nescau 1 14");
    expect(r.items[0].name).toBe("nescau 14");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBeUndefined();
  });

  it('preço com milhar: queijo 1 2.500,99 → 2500.99', () => {
    const r = analisarLista("queijo 1 2.500,99");
    // normalizeCurrency remove "." (thousands) and replaces "," → "."
    // "2.500,99" → "2500,99" → "2500.99"
    expect(r.items[0].price).toBe(2500.99);
  });

  it('input vazio retorna array vazio', () => {
    expect(analisarLista("").items).toEqual([]);
    expect(analisarLista("   ").items).toEqual([]);
  });

  it('linha só com símbolo é ignorada', () => {
    expect(analisarLista("---\n***").items).toEqual([]);
  });

  it('200 itens não quebra', () => {
    const lines = Array.from({ length: 200 }, (_, i) => `item ${i + 1} 1 ${(i + 1) % 2 === 0 ? `${((i % 10) + 1).toFixed(2)}` : ""}`);
    const r = analisarLista(lines.join("\n").replace(/\b0\.00\b/g, ""));
    expect(r.items.length).toBeGreaterThan(0);
  });

  it('whatsapp real: copia de grupo', () => {
    const input = `📋 *LISTA COMPRAS*
    
[ ]  Arroz 5kg  28,90
[ ]  Feijão 1kg  8,49
[x]  Óleo 900ml  7,99
    Leite 3  4,50
    •  Café 500g  18,90`;
    const r = analisarLista(input);
    expect(r.items.length).toBeGreaterThanOrEqual(4);
    expect(r.items.some(i => i.name.includes("arroz"))).toBe(true);
    expect(r.items.some(i => i.price === 28.90)).toBe(true);
  });

  it('nome composto sem preço', () => {
    const r = analisarLista("sabão em pó 2kg");
    expect(r.items[0].name).toBe("sabão em pó");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBeUndefined();
  });

  it('unidade g: queijo 200g 8,50', () => {
    const r = analisarLista("queijo 200g 8,50");
    expect(r.items[0].name).toBe("queijo");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(8.50);
  });

  // === Semantic numbers in names ===

  it('shampoo 2 em 1 → qty=1, números ficam no nome completo', () => {
    const r = analisarLista("shampoo 2 em 1");
    expect(r.items[0].name).toBe("shampoo 2 em 1");
    expect(r.items[0].qty).toBe(1);
  });

  it('café 3 corações → qty=1, 3 fica no nome', () => {
    const r = analisarLista("café 3 corações");
    expect(r.items[0].name).toBe("café 3 corações");
    expect(r.items[0].qty).toBe(1);
  });

  it('xbox 360 → qty=1, 360 fica no nome', () => {
    const r = analisarLista("xbox 360");
    expect(r.items[0].name).toBe("xbox 360");
    expect(r.items[0].qty).toBe(1);
  });

  it('7 belo → qty=1, 7 fica no nome', () => {
    const r = analisarLista("7 belo");
    expect(r.items[0].name).toBe("7 belo");
    expect(r.items[0].qty).toBe(1);
  });

  it('refri 2L → qty=1, L é unidade técnica', () => {
    const r = analisarLista("refri 2L");
    expect(r.items[0].name).toBe("refri");
    expect(r.items[0].qty).toBe(1);
  });

  it('frango 1kg → qty=1, kg é unidade', () => {
    const r = analisarLista("frango 1kg");
    expect(r.items[0].name).toBe("frango");
    expect(r.items[0].qty).toBe(1);
  });

  // === Decorator sequences ===

  it('arroz ..... 5,99 → dots decorativos removidos, preço extraído', () => {
    const r = analisarLista("arroz ..... 5,99");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].price).toBe(5.99);
  });

  it('linha com ... sem nome é ignorada', () => {
    expect(analisarLista("........ 8,90").items).toEqual([]);
  });
});
