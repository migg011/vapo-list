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

    it("não expande quando duas regras diferentes casam", () => {
      expect(expandirAbreviacaoFiscal("Refrig Molho Tradic")).toBe("Refrig Molho Tradic");
    });

    it("devolve o nome intacto quando nada casa", () => {
      expect(expandirAbreviacaoFiscal("Pao Qjo Bh Trad 1 kg")).toBe("Pao Qjo Bh Trad 1 kg");
    });

    it("devolve vazio para nome vazio", () => {
      expect(expandirAbreviacaoFiscal("")).toBe("");
    });
  });
});
