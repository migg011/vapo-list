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
