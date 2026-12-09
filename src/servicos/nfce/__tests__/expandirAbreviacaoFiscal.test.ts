import { describe, it, expect } from "vitest";
import { expandirAbreviacaoFiscal } from "@/servicos/nfce/expandirAbreviacaoFiscal";

describe("expandirAbreviacaoFiscal", () => {
  describe("abreviações no início do nome", () => {
    it("expande o prefixo Refrig", () => {
      expect(expandirAbreviacaoFiscal("Refrig Coca Cola 2 l")).toBe("Refrigerante Coca Cola 2 l");
    });

    it("expande o prefixo Desinf", () => {
      expect(expandirAbreviacaoFiscal("Desinf Aquafast 5 l")).toBe("Desinfetante Aquafast 5 l");
    });

    it("expande o prefixo Shamp", () => {
      expect(expandirAbreviacaoFiscal("Shamp Darling 650 ml")).toBe("Shampoo Darling 650 ml");
    });

    it("expande o prefixo composto Beb Refrig", () => {
      expect(expandirAbreviacaoFiscal("Beb Refrig Antartica")).toBe("Bebida Refrigerante Antartica");
    });

    it("não confunde Beb Refrig com Refrig no meio", () => {
      expect(expandirAbreviacaoFiscal("Beb Refrig Antartica"))
        .not.toContain("Bebida Refrigerante Refrigerante");
    });
  });

  describe("abreviações de produto validadas em cupons", () => {
    it.each([
      ["Cr Leite Elege Levis", "Creme De Leite Elege Levis"],
      ["Leit Cond Moca Semid", "Leite Condensado Moca Semid"],
      ["Lte Cond Pirac", "Leite Condensado Pirac"],
      ["Leit Damare 1 l", "Leite Damare 1 l"],
      ["Tom Salada kg", "Tomate Salada kg"],
      ["Az Oliva Extra Virgem", "Azeite Oliva Extra Virgem"],
      ["Bic Sodio 100 g", "Bicarbonato Sodio 100 g"],
      ["Emp Frango 1 kg", "Empanado Frango 1 kg"],
      ["Filé De Tambarqui Kg", "Filé De Tambaqui Kg"],
      ["Choc Neugebauer 80 g", "Chocolate Neugebauer 80 g"],
      ["Achoc Po Toddy 700 g", "Achocolatado Em Pó Toddy 700 g"],
      ["Papel Hig Noble 12 un", "Papel Higiênico Noble 12 un"],
      ["Beb Lac Ferm Betania 900 ml", "Bebida Láctea Fermentada Betania 900 ml"],
      ["Batata Cong Rapipap 2 kg", "Batata Congelada Rapipap 2 kg"],
      ["Oleo Soja Granol Pet 900 ml", "Óleo De Soja Granol Pet 900 ml"],
      ["Salg Milho Elma Chips 140 g", "Salgadinho De Milho Elma Chips 140 g"],
      ["Agua Min Mineir", "Água Mineral Mineir"],
      ["Pres Perdigao K", "Presunto Perdigao K"],
      ["Amac Downy Conc 1,6 l", "Amaciante Downy Conc 1,6 l"],
      ["Deterg Limpol Coco 500 ml", "Detergente Limpol Coco 500 ml"],
      ["Cr Dent Colgate", "Pasta de Dente Colgate"],
      ["Feij Pto Kicaldo 1 kg", "Feijão Preto Kicaldo 1 kg"],
      ["Feij Carioca Kicaldo 1 kg", "Feijão Carioca Kicaldo 1 kg"],
      ["Fgo Caip Nho Bento kg", "Frango Caipira Nho Bento kg"],
      ["Cerv Ln Heineken 330 ml", "Cerveja Ln Heineken 330 ml"],
      ["Iog Itambe Milk 170 g Nat", "Iogurte Itambe Milk 170 g Nat"],
      ["Mantg Itambe Tab 200 g C Sal", "Manteiga Itambe Tab 200 g C Sal"],
      ["Marg Qualy 500 g", "Margarina Qualy 500 g"],
      ["Torr Bauducco 160 g", "Torrada Bauducco 160 g"],
      ["Maion Hellmanns 500 g", "Maionese Hellmanns 500 g"],
      ["Sard Coqueiro 125 g Oleo", "Sardinha Coqueiro 125 g Oleo"],
      ["Hid Nivea 200 ml", "Hidratante Nivea 200 ml"],
      ["Sh Clear 400 ml", "Shampoo Clear 400 ml"],
      ["Beb Lactea Isis 900 g Ameixa", "Bebida Láctea Isis 900 g Ameixa"],
      ["Inset Aer Raid 420 ml 365 g Multi Insetos", "Inseticida Aerossol Raid 420 ml 365 g Multi Insetos"],
      ["Lte Desn Pirac 1 l", "Leite Desnatado Pirac 1 l"],
      ["Agua Sanit Brannix Branca 1 l", "Água Sanitária Brannix Branca 1 l"],
      ["Arroz Parb Pop T2 1 kg", "Arroz Parboilizado Pop T2 1 kg"],
      ["Pao Forma Naturista Vale Sol 400 g", "Pão De Forma Naturista Vale Sol 400 g"],
      ["Coxao M Bov Resf Masterboi Ped kg", "Coxão Mole Bovina Resfriado Masterboi Ped kg"],
      ["Sbt Protex 90 g", "Sabonete Protex 90 g"],
      ["Sab Po Omo 1 kg", "Sabão Em Pó Omo 1 kg"],
      ["Sab Liq Neutrox", "Sabão Líquido Neutrox"],
      ["Lava Roupas Liq Uau Active 5 l", "Lava Roupas Líquido Uau Active 5 l"],
      ["Lava Loucas Liq Ype 500 ml", "Lava Louças Líquido Ype 500 ml"],
      ["Achoc Liq Pirakids 200 ml", "Achocolatado Líquido Pirakids 200 ml"],
      ["Choc Suico Neugebauer 90 g", "Chocolate Suíço Neugebauer 90 g"],
      ["Far Kodilar 300 g Temp Picante", "Farofa Kodilar 300 g Temp Picante"],
      ["Apar Barb Probak Leve 7 Pague 5", "Barbeador Probak Leve 7 Pague 5"],
      ["Prot Dia Carefree Prot Ab 15 un", "Absorvente Carefree Prot Ab 15 un"],
      ["Haste Flex J J 75 un", "Hastes Flexíveis J J 75 un"],
      ["Beb Energ Monster The Doctor 473 ml", "Bebida Energética Monster The Doctor 473 ml"],
      ["Composto Lact Dobon Vitaminado 400 g", "Composto Lácteo Dobon Vitaminado 400 g"],
      ["Ling Fgo Aurora Emb Kg", "Linguiça de Frango Aurora Emb Kg"],
      ["Steak Fgo Perd Emp 100 g", "Steak de Frango Perd Emp 100 g"],
      ["Presunto Peru Perd Fat Kg", "Presunto de Peru Perd Fat Kg"],
      ["Pastilha Ades Pato Floral Of Especial", "Pastilha Sanitária Pato Floral Of Especial"],
      ["Desod Aer Nivea B W Power 200 ml", "Desodorante Aer Nivea B W Power 200 ml"],
      ["Mist Lact Cond Mococa 395 g", "Mistura Láctea Condensada Mococa 395 g"],
      ["Mist Creme Lte Mococa 200 g", "Creme De Leite Mococa 200 g"],
      ["Gelat Po Oetker Morango 20 g", "Gelatina Em Pó Oetker Morango 20 g"],
      ["Enx Bucal Colgate Clean Mint 500 ml", "Enxaguante Bucal Colgate Clean Mint 500 ml"],
      ["Chicken Fgo Perd Trad 1 kg", "Frango Perd Trad 1 kg"],
      ["Qj Mussarela Toya Fat Kg", "Queijo Mussarela Toya Fat Kg"],
      ["Cha Oetker Erva Doce 16 g", "Chá Oetker Erva Doce 16 g"],
    ])("transcreve %s para %s", (entrada, esperado) => {
      expect(expandirAbreviacaoFiscal(entrada)).toBe(esperado);
    });

    it("prefere a regra mais específica quando uma contém a outra", () => {
      expect(expandirAbreviacaoFiscal("Leit Cond Moca Semid"))
        .toBe("Leite Condensado Moca Semid");
    });

    it("não muda o produto completo que já contém a palavra", () => {
      expect(expandirAbreviacaoFiscal("Tomate Salada")).toBe("Tomate Salada");
      expect(expandirAbreviacaoFiscal("Azeite Extra Virgem")).toBe("Azeite Extra Virgem");
      expect(expandirAbreviacaoFiscal("Bicarbonato De Sodio")).toBe("Bicarbonato De Sodio");
      expect(expandirAbreviacaoFiscal("Empanado De Frango")).toBe("Empanado De Frango");
      expect(expandirAbreviacaoFiscal("Tambaqui Kg")).toBe("Tambaqui Kg");
      expect(expandirAbreviacaoFiscal("Champagne Demi Sec 750 ml")).toBe("Champagne Demi Sec 750 ml");
    });
  });

  describe("abreviações no fim do nome", () => {
    it("expande Tradic no fim", () => {
      expect(expandirAbreviacaoFiscal("Molho Tomate Ole 300 g Sache Tradic"))
        .toBe("Molho Tomate Ole 300 g Sache Tradicional");
    });

    it("expande Cong no fim", () => {
      expect(expandirAbreviacaoFiscal("Coxa S Coxa Trad Imec Kg Cong"))
        .toBe("Coxa S Coxa Trad Imec Kg Congelada");
    });

    it("não expande Tradic no começo", () => {
      expect(expandirAbreviacaoFiscal("Tradic Molho Tomate")).toBe("Tradic Molho Tomate");
    });

    it("não expande Cong no começo", () => {
      expect(expandirAbreviacaoFiscal("Cong Coxa Kg")).toBe("Cong Coxa Kg");
    });
  });

  describe("abreviação no meio do nome", () => {
    it("expande Instant antes de outra palavra", () => {
      expect(expandirAbreviacaoFiscal("Leite Po Elege 400 g Instant Int"))
        .toBe("Leite Po Elege 400 g Instantâneo Int");
    });

    it("não expande Instant dentro de Instantâneo", () => {
      expect(expandirAbreviacaoFiscal("Leite Po Instantâneo")).toBe("Leite Po Instantâneo");
    });

    it("não expande Instant colado a letras", () => {
      expect(expandirAbreviacaoFiscal("XInstant 400 g")).toBe("XInstant 400 g");
    });

    it("não expande Cong dentro de Congelada", () => {
      expect(expandirAbreviacaoFiscal("Coxa Congelada Kg")).toBe("Coxa Congelada Kg");
    });
  });

  describe("regras que dependem do produto inteiro", () => {
    it("expande Integ só em Leite", () => {
      expect(expandirAbreviacaoFiscal("Leite Uht Tirol 1 l T Rosca Integ"))
        .toBe("Leite Uht Tirol 1 l T Rosca Integral");
      expect(expandirAbreviacaoFiscal("Suco Tirol Integ")).toBe("Suco Tirol Integ");
    });

    it("expande C Ovos só depois de Massa", () => {
      expect(expandirAbreviacaoFiscal("Massa C Ovos Nordeste 500 g"))
        .toBe("Massa Com Ovos Nordeste 500 g");
      expect(expandirAbreviacaoFiscal("Bolacha C Ovos")).toBe("Bolacha C Ovos");
    });

    it("expande Fat só em Queijo", () => {
      expect(expandirAbreviacaoFiscal("Queijo Mussarela Rodeio 400 g Fat"))
        .toBe("Queijo Mussarela Rodeio 400 g Fatiado");
      expect(expandirAbreviacaoFiscal("Queijo Mussarela 400 g Fatado"))
        .toBe("Queijo Mussarela 400 g Fatado");
    });

    it("expande C G só em Agua Mineral", () => {
      expect(expandirAbreviacaoFiscal("Agua Mineral Elan 500 ml C G"))
        .toBe("Agua Mineral Elan 500 ml Com Gás");
      expect(expandirAbreviacaoFiscal("Agua Mineral Elan C Gelo"))
        .toBe("Agua Mineral Elan C Gelo");
    });
  });

  describe("casos ambíguos permanecem intactos", () => {
    it("não expande quando o trecho se repete", () => {
      expect(expandirAbreviacaoFiscal("Refrig Fruki Refrig 2 l")).toBe("Refrig Fruki Refrig 2 l");
      expect(expandirAbreviacaoFiscal("Beb Refrig Beb Refrig")).toBe("Beb Refrig Beb Refrig");
    });

    it("expande regras diferentes em trechos que não se tocam", () => {
      expect(expandirAbreviacaoFiscal("Refrig Molho Tradic"))
        .toBe("Refrigerante Molho Tradicional");
    });

    it("devolve o nome intacto quando nada casa", () => {
      expect(expandirAbreviacaoFiscal("Qjo Bh Trad 1 kg")).toBe("Qjo Bh Trad 1 kg");
    });

    it("devolve vazio para nome vazio", () => {
      expect(expandirAbreviacaoFiscal("")).toBe("");
    });
  });

  describe("gênero do congelado", () => {
    it.each([
      ["Meio Asa Seara 1 kg Cong", "Meio Asa Seara 1 kg Congelado"],
      ["Frango Cong", "Frango Congelado"],
      ["File Peixe Cong", "Filé Peixe Congelado"],
      ["Batata Cong Rapipap 2 kg", "Batata Congelada Rapipap 2 kg"],
      ["Coxa S Coxa Trad Imec Kg Cong", "Coxa S Coxa Trad Imec Kg Congelada"],
      ["Pizza Cong", "Pizza Congelada"],
    ])("transcreve %s para %s", (entrada, esperado) => {
      expect(expandirAbreviacaoFiscal(entrada)).toBe(esperado);
    });
  });

  describe("várias abreviações na mesma descrição", () => {
    it("expande produto e qualificador em trechos diferentes", () => {
      expect(expandirAbreviacaoFiscal("Coracao Fgo Resf Granel Mauricea kg"))
        .toBe("Coração De Frango Resfriado Granel Mauricea kg");
    });

    it("expande composto e qualificador sem sobreposição", () => {
      expect(expandirAbreviacaoFiscal("Achoc Liq Pirakids 200 ml"))
        .toBe("Achocolatado Líquido Pirakids 200 ml");
    });

    it("mantém a trava quando os trechos se cruzam pela metade", () => {
      expect(expandirAbreviacaoFiscal("Refrig Fruki Refrig 2 l")).toBe("Refrig Fruki Refrig 2 l");
    });
  });

  describe("rejeições", () => {
    it("não mexe em nome que já está por extenso", () => {
      expect(expandirAbreviacaoFiscal("Sabonete Protex 90 g")).toBe("Sabonete Protex 90 g");
      expect(expandirAbreviacaoFiscal("Sabão Em Pó Omo 1 kg")).toBe("Sabão Em Pó Omo 1 kg");
      expect(expandirAbreviacaoFiscal("Congelado Frango")).toBe("Congelado Frango");
    });

    it("não expande abreviação de produto dentro de palavra maior", () => {
      expect(expandirAbreviacaoFiscal("Sabao Omo 1 kg")).toBe("Sabao Omo 1 kg");
      expect(expandirAbreviacaoFiscal("Cervejinha 330 ml")).toBe("Cervejinha 330 ml");
      expect(expandirAbreviacaoFiscal("Farinha De Trigo 1 kg")).toBe("Farinha De Trigo 1 kg");
      expect(expandirAbreviacaoFiscal("Farofa Pronta 300 g")).toBe("Farofa Pronta 300 g");
    });

    it("não inventa marca, variante ou medida", () => {
      expect(expandirAbreviacaoFiscal("Massa Ditalia Pastel 900 g Dg"))
        .toBe("Massa Ditalia Pastel 900 g Dg");
      expect(expandirAbreviacaoFiscal("Choc Neugebauer 90 g")).toBe("Chocolate Neugebauer 90 g");
      expect(expandirAbreviacaoFiscal("Suco Tirol Integ")).toBe("Suco Tirol Integ");
    });
  });
});
