import { describe, it, expect } from "vitest";
import { normalizarNomeDaNfce, chaveDeDeduplicacaoDaNfce } from "@/servicos/nfce/normalizarNomeDaNfce";

describe("normalizeNFCeName", () => {
  describe("structural cleanup", () => {
    it("trims whitespace", () => {
      expect(normalizarNomeDaNfce("  ARROZ  ")).toBe("Arroz");
    });

    it("colapsa múltiplos espaços", () => {
      expect(normalizarNomeDaNfce("ARROZ   BRANCO   5KG")).toBe("Arroz Branco 5kg");
    });

    it("remove caracteres invisíveis", () => {
      expect(normalizarNomeDaNfce("ARROZ\u0000BRANCO")).toBe("Arroz Branco");
      expect(normalizarNomeDaNfce("ARROZ\u200B BRANCO")).toBe("Arroz Branco");
      expect(normalizarNomeDaNfce("ARROZ\uFEFF BRANCO")).toBe("Arroz Branco");
    });

    it("remove tabulações", () => {
      expect(normalizarNomeDaNfce("ARROZ\tBRANCO")).toBe("Arroz Branco");
    });

    it("devolve vazio para entrada vazia", () => {
      expect(normalizarNomeDaNfce("")).toBe("");
    });

    it("devolve vazio para só espaços", () => {
      expect(normalizarNomeDaNfce("   ")).toBe("");
    });

    it("devolve vazio para null/undefined", () => {
      expect(normalizarNomeDaNfce(null as unknown as string)).toBe("");
      expect(normalizarNomeDaNfce(undefined as unknown as string)).toBe("");
    });
  });

  describe("EAN removal", () => {
    it("remove EAN de 13 dígitos do início", () => {
      expect(normalizarNomeDaNfce("7891025301511 CREME DE LEITE"))
        .toBe("Creme de Leite");
    });

    it("remove EAN de 14 dígitos do início", () => {
      expect(normalizarNomeDaNfce("12345678901234 ARROZ TIPO 1"))
        .toBe("Arroz Tipo 1");
    });

    it("remove EAN de 8 dígitos do início", () => {
      expect(normalizarNomeDaNfce("12345678 FEIJAO"))
        .toBe("Feijao");
    });

    it("NÃO remove EAN no meio da string", () => {
      expect(normalizarNomeDaNfce("PRODUTO 7891025301511"))
        .toBe("Produto 7891025301511");
    });

    it("NÃO remove números curtos do início", () => {
      expect(normalizarNomeDaNfce("123 ARROZ")).toBe("123 Arroz");
    });
  });

  describe("title case normalization", () => {
    it("lowercases everything as base", () => {
      expect(normalizarNomeDaNfce("cReMe dE LEITe")).toBe("Creme de Leite");
    });

    it("capitaliza a primeira letra de cada palavra", () => {
      expect(normalizarNomeDaNfce("arroz branco tipo 1"))
        .toBe("Arroz Branco Tipo 1");
    });

    it("trata entrada em CAIXA ALTA", () => {
      expect(normalizarNomeDaNfce("FEIJAO PRETO 1KG")).toBe("Feijao Preto 1kg");
    });

    it("trata entrada toda em minúsculas", () => {
      expect(normalizarNomeDaNfce("creme de leite")).toBe("Creme de Leite");
    });
  });

  describe("stopwords", () => {
    it("lowercases stopwords in middle", () => {
      expect(normalizarNomeDaNfce("CREME DE LEITE")).toBe("Creme de Leite");
      expect(normalizarNomeDaNfce("ARROZ DE CASCA")).toBe("Arroz de Casca");
      expect(normalizarNomeDaNfce("SUCO DE LARANJA")).toBe("Suco de Laranja");
    });

    it("capitaliza as palavras de parada no início da frase", () => {
      expect(normalizarNomeDaNfce("de oliveira")).toBe("De Oliveira");
      expect(normalizarNomeDaNfce("COM LEITE")).toBe("Com Leite");
    });

    it("trata todas as palavras de parada", () => {
      const stopwords = ["de", "da", "do", "das", "dos", "e", "com", "para", "sem", "por"];
      for (const sw of stopwords) {
        const result = normalizarNomeDaNfce(`ARROZ ${sw.toUpperCase()} CASCA`);
        expect(result).toBe(`Arroz ${sw} Casca`);
      }
    });
  });

  describe("acronyms preservation", () => {
    it("preserva USB", () => {
      expect(normalizarNomeDaNfce("CABO USB")).toBe("Cabo USB");
    });

    it("preserva HDMI", () => {
      expect(normalizarNomeDaNfce("CABO HDMI 2M")).toBe("Cabo HDMI 2m");
    });

    it("preserva NFC", () => {
      expect(normalizarNomeDaNfce("NFC-E TESTE")).toBe("NFC-E Teste");
    });

    it("preserva SSD", () => {
      expect(normalizarNomeDaNfce("SSD NVME 1TB")).toBe("SSD NVME 1TB");
    });

    it("preserva LED", () => {
      expect(normalizarNomeDaNfce("LAMPADA LED")).toBe("Lampada LED");
    });

    it("preserva RGB", () => {
      expect(normalizarNomeDaNfce("FITA RGB")).toBe("Fita RGB");
    });

    it("preserva CPU", () => {
      expect(normalizarNomeDaNfce("PROCESSADOR CPU")).toBe("Processador CPU");
    });

    it("preserva GPU", () => {
      expect(normalizarNomeDaNfce("PLACA GPU")).toBe("Placa GPU");
    });

    it("preserva WIFI", () => {
      expect(normalizarNomeDaNfce("ADAPTADOR WIFI")).toBe("Adaptador WIFI");
    });

    it("preserva múltiplas siglas no mesmo nome", () => {
      expect(normalizarNomeDaNfce("SSD NVME 1TB CPU"))
        .toBe("SSD NVME 1TB CPU");
    });
  });

  describe("unit normalization", () => {
    it("normaliza 500ml", () => {
      expect(normalizarNomeDaNfce("REFRIGERANTE 500ML"))
        .toBe("Refrigerante 500ml");
    });

    it("normaliza 2L", () => {
      expect(normalizarNomeDaNfce("REFRIGERANTE 2L"))
        .toBe("Refrigerante 2L");
    });

    it("normaliza 1kg", () => {
      expect(normalizarNomeDaNfce("ARROZ 1KG"))
        .toBe("Arroz 1kg");
    });

    it("normaliza 500g", () => {
      expect(normalizarNomeDaNfce("FEIJAO 500G"))
        .toBe("Feijao 500g");
    });

    it("preserva tokens só numéricos", () => {
      expect(normalizarNomeDaNfce("PRODUTO 123")).toBe("Produto 123");
    });

    it("preserva os números decimais", () => {
      expect(normalizarNomeDaNfce("PRODUTO 1,5KG")).toBe("Produto 1,5kg");
    });
  });

  describe("hyphenated words", () => {
    it("capitalizes both segments", () => {
      expect(normalizarNomeDaNfce("USB-C CABO")).toBe("USB-C Cabo");
    });

    it("preserva os hifenizados conhecidos", () => {
      expect(normalizarNomeDaNfce("NFC-E TESTE")).toBe("NFC-E Teste");
    });
  });

  describe("mixed case broken", () => {
    it("fixes cReMe dE LEITe", () => {
      expect(normalizarNomeDaNfce("cReMe dE LEITe")).toBe("Creme de Leite");
    });

    it("fixes aRrOz BrAnCo", () => {
      expect(normalizarNomeDaNfce("aRrOz BrAnCo")).toBe("Arroz Branco");
    });

    it("fixes random mixed case", () => {
      expect(normalizarNomeDaNfce("fEijAo PrEtO")).toBe("Feijao Preto");
    });
  });

  describe("real SEFAZ-AM products", () => {
    it("CREME DE LEITE", () => {
      expect(normalizarNomeDaNfce("CREME DE LEITE")).toBe("Creme de Leite");
    });

    it("ARROZ TIO JOAO 5KG", () => {
      expect(normalizarNomeDaNfce("ARROZ TIO JOAO 5KG")).toBe("Arroz Tio Joao 5kg");
    });

    it("LEITE EM PO ITALAC 400G", () => {
      expect(normalizarNomeDaNfce("LEITE EM PO ITALAC 400G")).toBe("Leite em Po Italac 400g");
    });

    it("OLEO DE SOJA 900ML", () => {
      expect(normalizarNomeDaNfce("OLEO DE SOJA 900ML")).toBe("Oleo de Soja 900ml");
    });

    it("ACUCAR REFINADO 1KG", () => {
      expect(normalizarNomeDaNfce("ACUCAR REFINADO 1KG")).toBe("Acucar Refinado 1kg");
    });

    it("CAFÉ SOLUVEL 200G", () => {
      expect(normalizarNomeDaNfce("CAFE SOLUVEL 200G")).toBe("Cafe Soluvel 200g");
    });

    it("SABAO EM PO 1KG", () => {
      expect(normalizarNomeDaNfce("SABAO EM PO 1KG")).toBe("Sabao em Po 1kg");
    });

    it("DETERGENTE YPE 500ML", () => {
      expect(normalizarNomeDaNfce("DETERGENTE YPE 500ML")).toBe("Detergente Ype 500ml");
    });

    it("PAPEL HIGIENICO 12 UN", () => {
      expect(normalizarNomeDaNfce("PAPEL HIGIENICO 12 UN")).toBe("Papel Higienico 12 UN");
    });

    it("AGUA SANITARIA 2L", () => {
      expect(normalizarNomeDaNfce("AGUA SANITARIA 2L")).toBe("Agua Sanitaria 2L");
    });

    it("BISCOITO CREAM CRACKER 400G", () => {
      expect(normalizarNomeDaNfce("BISCOITO CREAM CRACKER 400G"))
        .toBe("Biscoito Cream Cracker 400g");
    });

    it("7891025301511 CREME DE LEITE ITALAC TP 200G", () => {
      expect(normalizarNomeDaNfce("7891025301511   CREME   DE LEITE ITALAC TP 200G"))
        .toBe("Creme de Leite Italac Tp 200g");
    });

    it("real SEFAZ-AM ARROZ TIPO 1 KG", () => {
      expect(normalizarNomeDaNfce("ARROZ TIPO 1 KG")).toBe("Arroz Tipo 1 KG");
    });

    it("real SEFAZ-AM FEIJÃO PRETO 1KG", () => {
      expect(normalizarNomeDaNfce("FEIJÃO PRETO 1KG")).toBe("Feijão Preto 1kg");
    });

    it("real SEFAZ-AM LEITE INTEGRAL 1L", () => {
      expect(normalizarNomeDaNfce("LEITE INTEGRAL 1L")).toBe("Leite Integral 1L");
    });

    it("real SEFAZ-AM ÓLEO DE SOJA 900ML", () => {
      expect(normalizarNomeDaNfce("ÓLEO DE SOJA 900ML")).toBe("Óleo de Soja 900ml");
    });
  });

  describe("semantic preservation", () => {
    it("preserva os nomes de marca", () => {
      expect(normalizarNomeDaNfce("COCA COLA 2L")).toBe("Coca Cola 2L");
      expect(normalizarNomeDaNfce("NESTLE NECAU")).toBe("Nestle Necau");
    });

    it("preserva sabores e variantes", () => {
      expect(normalizarNomeDaNfce("SUCO DE LARANJA NATURAL"))
        .toBe("Suco de Laranja Natural");
      expect(normalizarNomeDaNfce("LEITE INTEGRAL SEM LACTOSE"))
        .toBe("Leite Integral sem Lactose");
    });

    it("preserva a diferenciação de produtos", () => {
      const a = normalizarNomeDaNfce("ARROZ BRANCO 5KG");
      const b = normalizarNomeDaNfce("ARROZ INTEGRAL 5KG");
      expect(a).not.toBe(b);
    });

    it("NÃO destrói informação importante", () => {
      expect(normalizarNomeDaNfce("USB")).toBe("USB");
      expect(normalizarNomeDaNfce("HDMI")).toBe("HDMI");
      expect(normalizarNomeDaNfce("NFC-E")).toBe("NFC-E");
      expect(normalizarNomeDaNfce("SSD NVME")).toBe("SSD NVME");
      expect(normalizarNomeDaNfce("3M")).toBe("3m");
      expect(normalizarNomeDaNfce("2L")).toBe("2L");
    });
  });

  describe("casos de borda destrutivos", () => {
    it("caractere único", () => {
      expect(normalizarNomeDaNfce("A")).toBe("A");
    });

    it("número único", () => {
      expect(normalizarNomeDaNfce("1")).toBe("1");
    });

    it("só espaços e símbolos", () => {
      expect(normalizarNomeDaNfce("...---...")).toBe("...---...");
    });

    it("nome muito longo", () => {
      const long = "ARROZ ".repeat(100).trim();
      const result = normalizarNomeDaNfce(long);
      expect(result.length).toBeGreaterThan(0);
      expect(result).toMatch(/^Arroz/);
    });

    it("unicode emojis stripped", () => {
      const result = normalizarNomeDaNfce("ARROZ 🍚 BRANCO");
      expect(result).toBe("Arroz Branco");
    });

    it("mixed unicode scripts", () => {
      const result = normalizarNomeDaNfce("ARROZ 日本 BRANCO");
      expect(result).toBe("Arroz 日本 Branco");
    });

    it("só EAN devolve vazio", () => {
      expect(normalizarNomeDaNfce("7891025301511")).toBe("");
    });

    it("EAN só com espaços devolve vazio", () => {
      expect(normalizarNomeDaNfce("7891025301511   ")).toBe("");
    });
  });
});

describe("dedupeKeyNFCe", () => {
  it("normaliza para comparação de dedup", () => {
    expect(chaveDeDeduplicacaoDaNfce("Creme de Leite")).toBe("cremedeleite");
    expect(chaveDeDeduplicacaoDaNfce("CREME DE LEITE")).toBe("cremedeleite");
    expect(chaveDeDeduplicacaoDaNfce("creme de leite")).toBe("cremedeleite");
  });

  it("remove acentos para a comparação", () => {
    expect(chaveDeDeduplicacaoDaNfce("CAFE")).toBe(chaveDeDeduplicacaoDaNfce("CAFÉ"));
    expect(chaveDeDeduplicacaoDaNfce("AÇUCAR")).toBe(chaveDeDeduplicacaoDaNfce("AÇÚCAR"));
  });

  it("remove tudo que não é alfanumérico", () => {
    expect(chaveDeDeduplicacaoDaNfce("Creme de Leite")).toBe("cremedeleite");
    expect(chaveDeDeduplicacaoDaNfce("Creme-de-Leite")).toBe("cremedeleite");
    expect(chaveDeDeduplicacaoDaNfce("Creme  de  Leite")).toBe("cremedeleite");
  });

  it("mesmo nome gera a mesma chave", () => {
    const a = normalizarNomeDaNfce("CREME DE LEITE ITALAC 200G");
    const b = normalizarNomeDaNfce("Creme de Leite Italac 200g");
    expect(chaveDeDeduplicacaoDaNfce(a)).toBe(chaveDeDeduplicacaoDaNfce(b));
  });

  it("nomes diferentes geram chaves diferentes", () => {
    const a = normalizarNomeDaNfce("ARROZ BRANCO");
    const b = normalizarNomeDaNfce("ARROZ INTEGRAL");
    expect(chaveDeDeduplicacaoDaNfce(a)).not.toBe(chaveDeDeduplicacaoDaNfce(b));
  });
});
