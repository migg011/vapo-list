import { describe, it, expect } from "vitest";
import { normalizeNFCeName, dedupeKeyNFCe } from "@/services/nfce/normalizeNFCeName";

describe("normalizeNFCeName", () => {
  describe("structural cleanup", () => {
    it("trims whitespace", () => {
      expect(normalizeNFCeName("  ARROZ  ")).toBe("Arroz");
    });

    it("collapses multiple spaces", () => {
      expect(normalizeNFCeName("ARROZ   BRANCO   5KG")).toBe("Arroz Branco 5kg");
    });

    it("removes invisible characters", () => {
      expect(normalizeNFCeName("ARROZ\u0000BRANCO")).toBe("Arroz Branco");
      expect(normalizeNFCeName("ARROZ\u200B BRANCO")).toBe("Arroz Branco");
      expect(normalizeNFCeName("ARROZ\uFEFF BRANCO")).toBe("Arroz Branco");
    });

    it("removes tabs", () => {
      expect(normalizeNFCeName("ARROZ\tBRANCO")).toBe("Arroz Branco");
    });

    it("returns empty for empty input", () => {
      expect(normalizeNFCeName("")).toBe("");
    });

    it("returns empty for whitespace-only", () => {
      expect(normalizeNFCeName("   ")).toBe("");
    });

    it("returns empty for null/undefined", () => {
      expect(normalizeNFCeName(null as unknown as string)).toBe("");
      expect(normalizeNFCeName(undefined as unknown as string)).toBe("");
    });
  });

  describe("EAN removal", () => {
    it("removes 13-digit EAN from start", () => {
      expect(normalizeNFCeName("7891025301511 CREME DE LEITE"))
        .toBe("Creme de Leite");
    });

    it("removes 14-digit EAN from start", () => {
      expect(normalizeNFCeName("12345678901234 ARROZ TIPO 1"))
        .toBe("Arroz Tipo 1");
    });

    it("removes 8-digit EAN from start", () => {
      expect(normalizeNFCeName("12345678 FEIJAO"))
        .toBe("Feijao");
    });

    it("does NOT remove EAN in middle of string", () => {
      expect(normalizeNFCeName("PRODUTO 7891025301511"))
        .toBe("Produto 7891025301511");
    });

    it("does NOT remove short numbers from start", () => {
      expect(normalizeNFCeName("123 ARROZ")).toBe("123 Arroz");
    });
  });

  describe("title case normalization", () => {
    it("lowercases everything as base", () => {
      expect(normalizeNFCeName("cReMe dE LEITe")).toBe("Creme de Leite");
    });

    it("capitalizes first letter of each word", () => {
      expect(normalizeNFCeName("arroz branco tipo 1"))
        .toBe("Arroz Branco Tipo 1");
    });

    it("handles ALL CAPS input", () => {
      expect(normalizeNFCeName("FEIJAO PRETO 1KG")).toBe("Feijao Preto 1kg");
    });

    it("handles all lowercase input", () => {
      expect(normalizeNFCeName("creme de leite")).toBe("Creme de Leite");
    });
  });

  describe("stopwords", () => {
    it("lowercases stopwords in middle", () => {
      expect(normalizeNFCeName("CREME DE LEITE")).toBe("Creme de Leite");
      expect(normalizeNFCeName("ARROZ DE CASCA")).toBe("Arroz de Casca");
      expect(normalizeNFCeName("SUCO DE LARANJA")).toBe("Suco de Laranja");
    });

    it("capitalizes stopwords at start of phrase", () => {
      expect(normalizeNFCeName("de oliveira")).toBe("De Oliveira");
      expect(normalizeNFCeName("COM LEITE")).toBe("Com Leite");
    });

    it("handles all stopwords", () => {
      const stopwords = ["de", "da", "do", "das", "dos", "e", "com", "para", "sem", "por"];
      for (const sw of stopwords) {
        const result = normalizeNFCeName(`ARROZ ${sw.toUpperCase()} CASCA`);
        expect(result).toBe(`Arroz ${sw} Casca`);
      }
    });
  });

  describe("acronyms preservation", () => {
    it("preserves USB", () => {
      expect(normalizeNFCeName("CABO USB")).toBe("Cabo USB");
    });

    it("preserves HDMI", () => {
      expect(normalizeNFCeName("CABO HDMI 2M")).toBe("Cabo HDMI 2m");
    });

    it("preserves NFC", () => {
      expect(normalizeNFCeName("NFC-E TESTE")).toBe("NFC-E Teste");
    });

    it("preserves SSD", () => {
      expect(normalizeNFCeName("SSD NVME 1TB")).toBe("SSD NVME 1TB");
    });

    it("preserves LED", () => {
      expect(normalizeNFCeName("LAMPADA LED")).toBe("Lampada LED");
    });

    it("preserves RGB", () => {
      expect(normalizeNFCeName("FITA RGB")).toBe("Fita RGB");
    });

    it("preserves CPU", () => {
      expect(normalizeNFCeName("PROCESSADOR CPU")).toBe("Processador CPU");
    });

    it("preserves GPU", () => {
      expect(normalizeNFCeName("PLACA GPU")).toBe("Placa GPU");
    });

    it("preserves WIFI", () => {
      expect(normalizeNFCeName("ADAPTADOR WIFI")).toBe("Adaptador WIFI");
    });

    it("preserves multiple acronyms in same name", () => {
      expect(normalizeNFCeName("SSD NVME 1TB CPU"))
        .toBe("SSD NVME 1TB CPU");
    });
  });

  describe("unit normalization", () => {
    it("normalizes 500ml", () => {
      expect(normalizeNFCeName("REFRIGERANTE 500ML"))
        .toBe("Refrigerante 500ml");
    });

    it("normalizes 2L", () => {
      expect(normalizeNFCeName("REFRIGERANTE 2L"))
        .toBe("Refrigerante 2L");
    });

    it("normalizes 1kg", () => {
      expect(normalizeNFCeName("ARROZ 1KG"))
        .toBe("Arroz 1kg");
    });

    it("normalizes 500g", () => {
      expect(normalizeNFCeName("FEIJAO 500G"))
        .toBe("Feijao 500g");
    });

    it("preserves numeric-only tokens", () => {
      expect(normalizeNFCeName("PRODUTO 123")).toBe("Produto 123");
    });

    it("preserves decimal numbers", () => {
      expect(normalizeNFCeName("PRODUTO 1,5KG")).toBe("Produto 1,5kg");
    });
  });

  describe("hyphenated words", () => {
    it("capitalizes both segments", () => {
      expect(normalizeNFCeName("USB-C CABO")).toBe("USB-C Cabo");
    });

    it("preserves known hyphenated", () => {
      expect(normalizeNFCeName("NFC-E TESTE")).toBe("NFC-E Teste");
    });
  });

  describe("mixed case broken", () => {
    it("fixes cReMe dE LEITe", () => {
      expect(normalizeNFCeName("cReMe dE LEITe")).toBe("Creme de Leite");
    });

    it("fixes aRrOz BrAnCo", () => {
      expect(normalizeNFCeName("aRrOz BrAnCo")).toBe("Arroz Branco");
    });

    it("fixes random mixed case", () => {
      expect(normalizeNFCeName("fEijAo PrEtO")).toBe("Feijao Preto");
    });
  });

  describe("real SEFAZ-AM products", () => {
    it("CREME DE LEITE", () => {
      expect(normalizeNFCeName("CREME DE LEITE")).toBe("Creme de Leite");
    });

    it("ARROZ TIO JOAO 5KG", () => {
      expect(normalizeNFCeName("ARROZ TIO JOAO 5KG")).toBe("Arroz Tio Joao 5kg");
    });

    it("LEITE EM PO ITALAC 400G", () => {
      expect(normalizeNFCeName("LEITE EM PO ITALAC 400G")).toBe("Leite em Po Italac 400g");
    });

    it("OLEO DE SOJA 900ML", () => {
      expect(normalizeNFCeName("OLEO DE SOJA 900ML")).toBe("Oleo de Soja 900ml");
    });

    it("ACUCAR REFINADO 1KG", () => {
      expect(normalizeNFCeName("ACUCAR REFINADO 1KG")).toBe("Acucar Refinado 1kg");
    });

    it("CAFÉ SOLUVEL 200G", () => {
      expect(normalizeNFCeName("CAFE SOLUVEL 200G")).toBe("Cafe Soluvel 200g");
    });

    it("SABAO EM PO 1KG", () => {
      expect(normalizeNFCeName("SABAO EM PO 1KG")).toBe("Sabao em Po 1kg");
    });

    it("DETERGENTE YPE 500ML", () => {
      expect(normalizeNFCeName("DETERGENTE YPE 500ML")).toBe("Detergente Ype 500ml");
    });

    it("PAPEL HIGIENICO 12 UN", () => {
      expect(normalizeNFCeName("PAPEL HIGIENICO 12 UN")).toBe("Papel Higienico 12 UN");
    });

    it("AGUA SANITARIA 2L", () => {
      expect(normalizeNFCeName("AGUA SANITARIA 2L")).toBe("Agua Sanitaria 2L");
    });

    it("BISCOITO CREAM CRACKER 400G", () => {
      expect(normalizeNFCeName("BISCOITO CREAM CRACKER 400G"))
        .toBe("Biscoito Cream Cracker 400g");
    });

    it("7891025301511 CREME DE LEITE ITALAC TP 200G", () => {
      expect(normalizeNFCeName("7891025301511   CREME   DE LEITE ITALAC TP 200G"))
        .toBe("Creme de Leite Italac Tp 200g");
    });

    it("real SEFAZ-AM ARROZ TIPO 1 KG", () => {
      expect(normalizeNFCeName("ARROZ TIPO 1 KG")).toBe("Arroz Tipo 1 KG");
    });

    it("real SEFAZ-AM FEIJÃO PRETO 1KG", () => {
      expect(normalizeNFCeName("FEIJÃO PRETO 1KG")).toBe("Feijão Preto 1kg");
    });

    it("real SEFAZ-AM LEITE INTEGRAL 1L", () => {
      expect(normalizeNFCeName("LEITE INTEGRAL 1L")).toBe("Leite Integral 1L");
    });

    it("real SEFAZ-AM ÓLEO DE SOJA 900ML", () => {
      expect(normalizeNFCeName("ÓLEO DE SOJA 900ML")).toBe("Óleo de Soja 900ml");
    });
  });

  describe("semantic preservation", () => {
    it("preserves brand names", () => {
      expect(normalizeNFCeName("COCA COLA 2L")).toBe("Coca Cola 2L");
      expect(normalizeNFCeName("NESTLE NECAU")).toBe("Nestle Necau");
    });

    it("preserves flavors and variants", () => {
      expect(normalizeNFCeName("SUCO DE LARANJA NATURAL"))
        .toBe("Suco de Laranja Natural");
      expect(normalizeNFCeName("LEITE INTEGRAL SEM LACTOSE"))
        .toBe("Leite Integral sem Lactose");
    });

    it("preserves product differentiation", () => {
      const a = normalizeNFCeName("ARROZ BRANCO 5KG");
      const b = normalizeNFCeName("ARROZ INTEGRAL 5KG");
      expect(a).not.toBe(b);
    });

    it("does NOT destroy important information", () => {
      expect(normalizeNFCeName("USB")).toBe("USB");
      expect(normalizeNFCeName("HDMI")).toBe("HDMI");
      expect(normalizeNFCeName("NFC-E")).toBe("NFC-E");
      expect(normalizeNFCeName("SSD NVME")).toBe("SSD NVME");
      expect(normalizeNFCeName("3M")).toBe("3m");
      expect(normalizeNFCeName("2L")).toBe("2L");
    });
  });

  describe("destructive edge cases", () => {
    it("single character", () => {
      expect(normalizeNFCeName("A")).toBe("A");
    });

    it("single number", () => {
      expect(normalizeNFCeName("1")).toBe("1");
    });

    it("only spaces and symbols", () => {
      expect(normalizeNFCeName("...---...")).toBe("...---...");
    });

    it("very long name", () => {
      const long = "ARROZ ".repeat(100).trim();
      const result = normalizeNFCeName(long);
      expect(result.length).toBeGreaterThan(0);
      expect(result).toMatch(/^Arroz/);
    });

    it("unicode emojis stripped", () => {
      const result = normalizeNFCeName("ARROZ 🍚 BRANCO");
      expect(result).toBe("Arroz Branco");
    });

    it("mixed unicode scripts", () => {
      const result = normalizeNFCeName("ARROZ 日本 BRANCO");
      expect(result).toBe("Arroz 日本 Branco");
    });

    it("only EAN returns empty", () => {
      expect(normalizeNFCeName("7891025301511")).toBe("");
    });

    it("EAN with only spaces returns empty", () => {
      expect(normalizeNFCeName("7891025301511   ")).toBe("");
    });
  });
});

describe("dedupeKeyNFCe", () => {
  it("normalizes for dedup comparison", () => {
    expect(dedupeKeyNFCe("Creme de Leite")).toBe("cremedeleite");
    expect(dedupeKeyNFCe("CREME DE LEITE")).toBe("cremedeleite");
    expect(dedupeKeyNFCe("creme de leite")).toBe("cremedeleite");
  });

  it("strips accents for comparison", () => {
    expect(dedupeKeyNFCe("CAFE")).toBe(dedupeKeyNFCe("CAFÉ"));
    expect(dedupeKeyNFCe("AÇUCAR")).toBe(dedupeKeyNFCe("AÇÚCAR"));
  });

  it("removes all non-alphanumeric", () => {
    expect(dedupeKeyNFCe("Creme de Leite")).toBe("cremedeleite");
    expect(dedupeKeyNFCe("Creme-de-Leite")).toBe("cremedeleite");
    expect(dedupeKeyNFCe("Creme  de  Leite")).toBe("cremedeleite");
  });

  it("same name produces same key", () => {
    const a = normalizeNFCeName("CREME DE LEITE ITALAC 200G");
    const b = normalizeNFCeName("Creme de Leite Italac 200g");
    expect(dedupeKeyNFCe(a)).toBe(dedupeKeyNFCe(b));
  });

  it("different names produce different keys", () => {
    const a = normalizeNFCeName("ARROZ BRANCO");
    const b = normalizeNFCeName("ARROZ INTEGRAL");
    expect(dedupeKeyNFCe(a)).not.toBe(dedupeKeyNFCe(b));
  });
});
