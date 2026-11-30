import { vi, describe, it, expect } from "vitest";

// A fronteira do Firestore é mockada: sem isso o teste dependia de rede
// real (AGENTS §10 — "nunca depender de ambiente online") e podia estourar
// o tempo limite quando a máquina estava carregada.
vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({}),
  db: {},
}));

vi.mock("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  setDoc: vi.fn(async () => {}),
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
  serverTimestamp: () => "SERVER_TS",
}));

import { converterItensDaNfce } from "@/servicos/nfce/converterItensDaNfce";
import type { ProdutoDaNfce } from "@/servicos/nfce/tipos";

function makeItem(overrides: Partial<ProdutoDaNfce> = {}): ProdutoDaNfce {
  return {
    name: "ARROZ BRANCO 5KG",
    qty: 1,
    price: 25.9,
    ...overrides,
  };
}

describe("converterItensDaNfce", () => {
  it.each([
    ["BISC. REC. BAUDDUCO", "Biscoito Recheado Baudduco"],
    ["REF. REAL ORANGE 1X350ML", "Ref Real Orange 1 × 350 ml"],
    ["REF. REAL CLASSICO 1X350ML", "Ref Real Classico 1 × 350 ml"],
    ["BERMUDA EPP ERGONOMIC:PRETO:M", "Bermuda Epp Ergonomic Preto M"],
    ["32593LPMVDM1 REL. DE PULSO MONDAINE", "Rel De Pulso Mondaine"],
    ["TOMADA TRAMONT 2PT 10A 250V AR 57241 010", "Tomada Tramont 2pt 10 a 250 v Ar"],
    ["AGUA OXIG ALYNE CR V40 100ML 25211", "Agua Oxig Alyne Cr V40 100 ml"],
    ["ESPONJA ESFREB MULTIUSO L4P3", "Esponja Esfreb Multiuso Leve 4 Pague 3"],
    ["BISC NEST NESGRESCO RECH BAUNILHA 90G", "Biscoito Nest Nesgresco Recheado Baunilha 90 g"],
    ["BISC TORTINI CHOCOLATE 90GR", "Biscoito Tortini Chocolate 90 g"],
    ["SUCO PTO FAZEND FRUTA CITRICA 5LTS", "Suco Pto Fazend Fruta Citrica 5 l"],
    ["FILME PVC WYDA 25X15M", "Filme Pvc Wyda 25 × 15 m"],
    ["FARINHA MARCA BRANCA 10000 GR", "Farinha Marca Branca 10000 g"],
    ["ESC DENT COLGATE ZIG ZAG CARVAO 16FH 4UND", "Escova Dental Colgate Zig Zag Carvao 16fh 4 un"],
    ["ESC DENT COLGATE ZIG ZAG CARVAO REF: 16FH 4UN", "Escova Dental Colgate Zig Zag Carvao 4 un"],
    ["DETERG LIQ BRILUX COCO 500ML", "Detergente Líquido Brilux Coco 500 ml"],
    ["ENERG ELEV ORIGINAL", "Energético Elev Original"],
    ["HAMB EXCELSIOR 56G", "Hambúrger Excelsior 56 g"],
    ["REFRIG PEPSI 200ML", "Refrigerante Pepsi 200 ml"],
    ["REFRIG GUARANA ANTAR", "Refrigerante Guarana Antar"],
    ["DESINF PIN URCA 2L UN", "Desinfetante Pin Urca 2 l Un"],
    ["DESINF BAK 5L", "Desinfetante Bak 5 l"],
    ["DOVE HID FAC NOT 50ML", "Dove Hid Fac Not 50 ml"],
    ["PAO QJO BH TRAD 1KG", "Pao Qjo Bh Trad 1 kg"],
    ["REFRIG FRUKI REFRIG 2L", "Refrig Fruki Refrig 2 l"],
    ["SHAMP DARLING 650ML 2X1", "Shampoo Darling 650 ml 2 × 1"],
    ["LEITE UHT TIROL 1 L T ROSCA INTEG", "Leite Uht Tirol 1 l T Rosca Integral"],
    ["MASSA C/OVOS NORDESTE 500 G ESPAG", "Massa Com Ovos Nordeste 500 g Espag"],
    ["QUEIJO MUSSARELA RODEIO 400 G FAT", "Queijo Mussarela Rodeio 400 g Fatiado"],
    ["AGUA MINERAL ELAN 500 ML C/G", "Agua Mineral Elan 500 ml Com Gás"],
    ["BEB REFRIG ANTARTICA", "Bebida Refrigerante Antartica"],
    ["MOLHO TOMATE OLE 300G SACHE TRADIC", "Molho Tomate Ole 300 g Sache Tradicional"],
    ["COXA S/COXA TRAD IMEC KG CONG", "Coxa S Coxa Trad Imec Kg Congelada"],
    ["LEITE PO ELEGE 400G INSTANT INT", "Leite Po Elege 400 g Instantâneo Int"],
    ["GTIN: 7891025301511 LEITE SEM LACTOSE 1L", "Leite Sem Lactose 1 l"],
  ])("preserva os dados do produto ao formatar %s", async (nome, esperado) => {
    const [item] = await converterItensDaNfce([makeItem({ name: nome })]);
    expect(item).toMatchObject({ name: esperado, rawName: nome, qty: 1, price: 25.9 });
  });

  it("descarta descrições que contêm apenas um código identificado", async () => {
    expect(await converterItensDaNfce([makeItem({ name: "SKU: ABC-1234" })])).toEqual([]);
  });

  it("classifica a escova dental abreviada na nota como Higiene", async () => {
    const [item] = await converterItensDaNfce([makeItem({ name: "ESC DENT COLGATE ZIG ZAG CARVAO 16FH 4UN" })]);
    expect(item.categoryId).toBe("higiene");
  });

  it("converte um único ProdutoDaNfce em ItemParseado", async () => {
    const items = await converterItensDaNfce([makeItem()]);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("Arroz Branco 5 kg");
    expect(items[0].qty).toBe(1);
    expect(items[0].price).toBeCloseTo(25.9);
    expect(typeof items[0].categoryId).toBe("string");
  });

  it("normaliza os nomes para Title Case", async () => {
    const items = await converterItensDaNfce([makeItem({ name: "LEITE INTEGRAL 1L" })]);
    expect(items[0].name).toBe("Leite Integral 1 l");
  });

  it("deduplica nomes normalizados iguais", async () => {
    const items = await converterItensDaNfce([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "Arroz Branco 5kg" }),
    ]);
    expect(items).toHaveLength(1);
  });

  it("deduplica nomes que diferem só por pontuação", async () => {
    const items = await converterItensDaNfce([
      makeItem({ name: "CAFÉ 500G" }),
      makeItem({ name: "CAFÉ  500G" }),
    ]);
    expect(items).toHaveLength(1);
  });

  it("ignora itens com nome curto demais", async () => {
    expect(await converterItensDaNfce([makeItem({ name: "A" })])).toHaveLength(0);
  });

  it("ignora itens com nome vazio após a normalização", async () => {
    expect(await converterItensDaNfce([makeItem({ name: "   " })])).toHaveLength(0);
  });

  it("descarta price > PRECO_MAXIMO (9999.99)", async () => {
    expect(await converterItensDaNfce([makeItem({ price: 100000 })])).toHaveLength(0);
  });

  it("descarta qty > QUANTIDADE_MAXIMA (999)", async () => {
    expect(await converterItensDaNfce([makeItem({ qty: 5000 })])).toHaveLength(0);
  });

  it("trata itens sem preco", async () => {
    const items = await converterItensDaNfce([makeItem({ price: undefined })]);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBeUndefined();
  });

  it("limita qty=0 para 1", async () => {
    const items = await converterItensDaNfce([makeItem({ qty: 0 })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("descarta price Infinity", async () => {
    expect(await converterItensDaNfce([makeItem({ price: Infinity })])).toHaveLength(0);
  });

  it("descarta price NaN", async () => {
    expect(await converterItensDaNfce([makeItem({ price: NaN })])).toHaveLength(0);
  });

  it("limita qty Infinity para 1", async () => {
    const items = await converterItensDaNfce([makeItem({ qty: Infinity })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("preserva a quantidade fracionária em vez de arredondar (P2, §11)", async () => {
    // Comportamento novo, aprovado: os itens por peso da NFC-e (kg) chegavam
    // como inteiro ("0,970" → 1) e a inferência financeira trabalhava em
    // cima de qty mentirosa.
    const items = await converterItensDaNfce([makeItem({ qty: 1.5 })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1.5);
  });

  it("mantém o kg fracionário com os preços coerentes da nota", async () => {
    const items = await converterItensDaNfce([
      makeItem({ name: "MELANCIA FATIADA", qty: 0.97, price: 12.5, totalPrice: 12.13 }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(0.97);
    expect(items[0].price).toBe(12.5);
    expect(items[0].totalPrice).toBe(12.13);
  });

  it("arredonda o price para 2 casas decimais", async () => {
    const items = await converterItensDaNfce([makeItem({ price: 10.123 })]);
    expect(items[0].price).toBe(10.12);
  });

  it("trata price=0", async () => {
    const items = await converterItensDaNfce([makeItem({ price: 0 })]);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(0);
  });

  it("atribui a categoria a cada item", async () => {
    const items = await converterItensDaNfce([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "LEITE INTEGRAL 1L" }),
      makeItem({ name: "REFRIGERANTE COCA-COLA" }),
    ]);
    items.forEach((item) => {
      expect(typeof item.categoryId).toBe("string");
      expect(item.categoryId.length).toBeGreaterThan(0);
    });
  });

  it("trata entrada vazia", async () => {
    expect(await converterItensDaNfce([])).toEqual([]);
  });

  it("preserva vários itens diferentes", async () => {
    const items = await converterItensDaNfce([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "FEIJÃO PRETO 1KG" }),
      makeItem({ name: "LEITE INTEGRAL 1L" }),
    ]);
    expect(items).toHaveLength(3);
  });
});
