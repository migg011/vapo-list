import { describe, it, expect } from 'vitest';
import { analisarLista } from './analisarListaDeCompras';

describe('Semantic - Visual Residues', () => {

  it('asteriscos residuais no final: batata doce (3) ****** → nome=batata doce qty=3', () => {
    const r = analisarLista("Batata Doce (3) ******");
    expect(r.items[0].name).toBe("batata doce");
    expect(r.items[0].qty).toBe(3);
  });

  it('asteriscos no final sem preço: tomate ****** → nome=tomate qty=1', () => {
    const r = analisarLista("tomate ******");
    expect(r.items[0].name).toBe("tomate");
    expect(r.items[0].qty).toBe(1);
  });

  it('underlines residuais: leite _____ → nome=leite', () => {
    const r = analisarLista("leite _____");
    expect(r.items[0].name).toBe("leite");
  });

  it('hífens decorativos pós-extração: frango ------ → nome=frango', () => {
    const r = analisarLista("frango ------");
    expect(r.items[0].name).toBe("frango");
  });

  it('asteriscos no início: ****** tomate → nome=tomate', () => {
    const r = analisarLista("****** tomate");
    expect(r.items[0].name).toBe("tomate");
  });

  it('símbolos mistos residuais: arroz ~~~ *** ... → nome=arroz', () => {
    const r = analisarLista("arroz ~~~ *** ...");
    expect(r.items[0].name).toBe("arroz");
  });

  it('linha só de símbolos 3+ é ignorada', () => {
    expect(analisarLista("******").items).toEqual([]);
    expect(analisarLista("______").items).toEqual([]);
    expect(analisarLista("~~~~~").items).toEqual([]);
  });
});

describe('Semantic - Quantidade Contextual', () => {

  it('papel higiênico 12 rolos → qty=12 nome=papel higiênico', () => {
    const r = analisarLista("Papel Higiênico 12 rolos");
    expect(r.items[0].name).toBe("papel higiênico");
    expect(r.items[0].qty).toBe(12);
  });

  it('cerveja 350ml 12 38,00 → qty=12 nome=cerveja price=38.00 (350ml é especificação)', () => {
    const r = analisarLista("Cerveja 350ml 12 38,00");
    expect(r.items[0].name).toBe("cerveja");
    expect(r.items[0].qty).toBe(12);
    expect(r.items[0].price).toBe(38.00);
  });

  it('água 500ml 6 → qty=6 nome=água (500ml é especificação)', () => {
    const r = analisarLista("água 500ml 6");
    expect(r.items[0].name).toBe("água");
    expect(r.items[0].qty).toBe(6);
  });

  it('refri 2L 6 un → qty=6 nome=refri (2L é especificação técnica)', () => {
    const r = analisarLista("refri 2L 6 un");
    expect(r.items[0].name).toBe("refri");
    expect(r.items[0].qty).toBe(6);
  });

  it('ovos 30 unidades → qty=30 nome=ovos', () => {
    const r = analisarLista("ovos 30 unidades");
    expect(r.items[0].name).toBe("ovos");
    expect(r.items[0].qty).toBe(30);
  });

  it('cerveja 350ml lata 6 → qty=6 nome=cerveja lata (350ml é especificação)', () => {
    const r = analisarLista("Cerveja 350ml lata 6");
    expect(r.items[0].name).toBe("cerveja lata");
    expect(r.items[0].qty).toBe(6);
  });

  it('cerveja 350ml 12 latas → qty=12 nome=cerveja (350ml é especificação)', () => {
    const r = analisarLista("Cerveja 350ml 12 latas");
    expect(r.items[0].name).toBe("cerveja");
    expect(r.items[0].qty).toBe(12);
  });
});

describe('Semantic - Parênteses', () => {

  it('tomate (5) → qty=5 nome=tomate', () => {
    const r = analisarLista("Tomate (5)");
    expect(r.items[0].name).toBe("tomate");
    expect(r.items[0].qty).toBe(5);
  });

  it('banana (6) 12,50 → qty=6 nome=banana price=12.50', () => {
    const r = analisarLista("banana (6) 12,50");
    expect(r.items[0].name).toBe("banana");
    expect(r.items[0].qty).toBe(6);
    expect(r.items[0].price).toBe(12.50);
  });

  it('número grande em parênteses é ignorado: xbox (360) → qty=1 nome=xbox (360)', () => {
    const r = analisarLista("xbox (360)");
    expect(r.items[0].name).toBe("xbox");
    expect(r.items[0].qty).toBe(1);
  });
});

describe('Semantic - Volume vs Quantidade', () => {

  it('óleo 900ml → qty=1 (900ml é especificação técnica)', () => {
    const r = analisarLista("óleo 900ml");
    expect(r.items[0].name).toBe("óleo");
    expect(r.items[0].qty).toBe(1);
  });

  it('frango 1kg 12,90 → qty=1 nome=frango price=12.90 (unit-only)', () => {
    const r = analisarLista("frango 1kg 12,90");
    expect(r.items[0].name).toBe("frango");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(12.90);
  });

  it('queijo 200g → qty=1 (200g é especificação)', () => {
    const r = analisarLista("queijo 200g");
    expect(r.items[0].name).toBe("queijo");
    expect(r.items[0].qty).toBe(1);
  });

  it('arroz 5kg 25,00 → qty=1 nome=arroz price=25.00 (5kg é especificação)', () => {
    const r = analisarLista("arroz 5kg 25,00");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].qty).toBe(1);
    expect(r.items[0].price).toBe(25.00);
  });
});

describe('Semantic - Pure Integer + Regular Word (no regression)', () => {

  it('café 3 corações → qty=1 nome=café 3 corações', () => {
    const r = analisarLista("café 3 corações");
    expect(r.items[0].name).toBe("café 3 corações");
    expect(r.items[0].qty).toBe(1);
  });

  it('shampoo 2 em 1 → qty=1 nome=shampoo 2 em 1 (números ficam no nome)', () => {
    const r = analisarLista("shampoo 2 em 1");
    expect(r.items[0].name).toBe("shampoo 2 em 1");
    expect(r.items[0].qty).toBe(1);
  });

  it('xbox 360 → qty=1 nome=xbox 360', () => {
    const r = analisarLista("xbox 360");
    expect(r.items[0].name).toBe("xbox 360");
    expect(r.items[0].qty).toBe(1);
  });

  it('7 belo → qty=1 nome=7 belo', () => {
    const r = analisarLista("7 belo");
    expect(r.items[0].name).toBe("7 belo");
    expect(r.items[0].qty).toBe(1);
  });

  it('nescau 1 14 → qty=1 nome=nescau 14', () => {
    const r = analisarLista("nescau 1 14");
    expect(r.items[0].name).toBe("nescau 14");
    expect(r.items[0].qty).toBe(1);
  });

  it('coca 12 → qty=12 nome=coca', () => {
    const r = analisarLista("coca 12");
    expect(r.items[0].name).toBe("coca");
    expect(r.items[0].qty).toBe(12);
  });

  it('arroz 3 4,99 → qty=3 nome=arroz price=4.99', () => {
    const r = analisarLista("arroz 3 4,99");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].qty).toBe(3);
    expect(r.items[0].price).toBe(4.99);
  });
});

describe('Semantic - Simulação WhatsApp real', () => {

  it('lista whatsapp com asteriscos e cabeçalho', () => {
    const input = `📋 *LISTA COMPRAS*
      
      [ ]  Arroz 5kg  28,90
      [ ]  Feijão 1kg  8,49
      [x]  Óleo 900ml  7,99
      Leite 3  4,50
      •  Café 500g  18,90
      papel higiênico 12 rolos  35,90`;
    const r = analisarLista(input);
    expect(r.items.length).toBeGreaterThanOrEqual(5);
    expect(r.items.some(i => i.name.includes("arroz"))).toBe(true);
    const papel = r.items.find(i => i.name.includes("papel"));
    expect(papel?.qty).toBe(12);
    expect(papel?.price).toBe(35.90);
  });

  it('metadados zoados pós-whatsapp: banana ******* 2 5,99 → qty=2 price=5.99', () => {
    const r = analisarLista("banana ******* 2 5,99");
    expect(r.items[0].name).toBe("banana");
    expect(r.items[0].qty).toBe(2);
    expect(r.items[0].price).toBe(5.99);
  });

  it('emoji no meio não quebra: leite 🥛 3 6,50', () => {
    const r = analisarLista("leite 🥛 3 6,50");
    expect(r.items[0].name).toBe("leite");
    expect(r.items[0].qty).toBe(3);
  });
});

describe('Semantic - Nomes limpos (nenhum resíduo)', () => {

  it('nome não pode conter ******', () => {
    const r = analisarLista("tomate ******");
    expect(r.items[0].name).not.toMatch(/\*{3,}/);
    expect(r.items[0].name).toBe("tomate");
  });

  it('nome não pode conter .....', () => {
    const r = analisarLista("arroz .....");
    expect(r.items[0].name).not.toMatch(/\.{3,}/);
    expect(r.items[0].name).toBe("arroz");
  });

  it('nome não pode conter -----', () => {
    const r = analisarLista("frango -----");
    expect(r.items[0].name).not.toMatch(/-{3,}/);
    expect(r.items[0].name).toBe("frango");
  });

  it('nome não pode conter _____ no final', () => {
    const r = analisarLista("carne _____");
    expect(r.items[0].name).not.toMatch(/_{3,}/);
    expect(r.items[0].name).toBe("carne");
  });
});

describe('Semantic - Exact String Integrity', () => {
  it('nome terminado em z preservado: arroz', () => {
    const r = analisarLista("arroz");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].name.length).toBe(5);
  });

  it('nome terminado em z com quantidade: arroz 5kg', () => {
    const r = analisarLista("arroz 5kg");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].name.length).toBe(5);
  });

  it('nome terminado em z com preço: arroz 5,99', () => {
    const r = analisarLista("arroz 5,99");
    expect(r.items[0].name).toBe("arroz");
    expect(r.items[0].name.length).toBe(5);
  });

  it('nome terminado em x: xerox', () => {
    const r = analisarLista("xerox");
    expect(r.items[0].name).toBe("xerox");
    expect(r.items[0].name.length).toBe(5);
  });

  it('nome de caractere único: ovo', () => {
    const r = analisarLista("ovo");
    expect(r.items[0].name).toBe("ovo");
    expect(r.items[0].name.length).toBe(3);
  });

  it('nome com caracteres especiais internos: arroz integral', () => {
    const r = analisarLista("arroz integral");
    expect(r.items[0].name).toBe("arroz integral");
    expect(r.items[0].name.length).toBe(14);
  });

  it('nome preservado exato após extração de preço e quantidade', () => {
    const r = analisarLista("arroz tipo 1 5kg 3 25,90");
    expect(r.items[0].name).toBe("arroz tipo 1");
    expect(r.items[0].qty).toBe(3);
    expect(r.items[0].price).toBe(25.90);
  });
});
