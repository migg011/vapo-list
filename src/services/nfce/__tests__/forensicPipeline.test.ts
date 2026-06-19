import { describe, it, expect, beforeEach } from "vitest";
import {
  parseForensicDeterministic,
  calcularConfiancaFactual,
} from "../forensicPipeline";
import {
  buildForensicPrompt,
  buildForensicBatchPrompt,
  FORENSIC_NORMALIZATION_SYSTEM_PROMPT,
} from "../forensicPrompt";
import type { ForensicAuditFlags } from "../forensicTypes";

const ROOM_ID = "test-room-forensic";

function clearTestData() {
  localStorage.removeItem(`vapo_nfce_normcache:${ROOM_ID}`);
}

describe("Forensic Normalization Pipeline", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("parseForensicDeterministic", () => {
    describe("Extração básica", () => {
      it("normaliza nome simples com unidade explícita", () => {
        const result = parseForensicDeterministic("ARROZ TIPO 1 5KG", ROOM_ID);

        expect(result.nomeCanonico).toContain("Arroz");
        expect(result.quantidade).toBe(5);
        expect(result.unidadeMedida).toBe("kg");
        expect(result.categoriaMercado).toBeDefined();
        expect(result.auditoria.confiancaFactual).toBeGreaterThan(0.8);
      });

      it("extrai quantidade em mililitros", () => {
        const result = parseForensicDeterministic("COCA-COLA 350ML", ROOM_ID);

        expect(result.quantidade).toBe(350);
        expect(result.unidadeMedida).toBe("ml");
      });

      it("extrai multiplicador composto", () => {
        const result = parseForensicDeterministic("REFRIGERANTE 2X1L", ROOM_ID);

        expect(result.multiplicadorEmbalagem).toBe(2);
        expect(result.quantidade).toBe(1);
        expect(result.unidadeMedida).toBe("L");
      });

      it("extrai unidade 'un' para itens sem unidade explícita", () => {
        const result = parseForensicDeterministic("SABONETE LIQUIDO", ROOM_ID);

        expect(result.quantidade).toBe(1);
        expect(result.unidadeMedida).toBe("un");
      });

      it("preserva marca quando escrita literalmente", () => {
        const result = parseForensicDeterministic(
          "NESCAFE TORRADO E MOIDO 500G",
          ROOM_ID,
        );

        expect(result.nomeCanonico.toLowerCase()).toContain("nescafe");
        expect(result.auditoria.flags.marcaDeduzida).toBe(false);
      });
    });

    describe("Audit Flags", () => {
      it("marca unidadeInferida quando não há unidade no texto", () => {
        const result = parseForensicDeterministic("SABONETE LIQUIDO", ROOM_ID);

        expect(result.auditoria.flags.unidadeInferida).toBe(true);
      });

      it("não marca unidadeInferida quando unidade está explícita", () => {
        const result = parseForensicDeterministic("SABONETE 100G", ROOM_ID);

        expect(result.auditoria.flags.unidadeInferida).toBe(false);
      });

      it("detecta anomalia dimensional para quantidades absurdas", () => {
        const result = parseForensicDeterministic(
          "ARROZ 500 KG",
          ROOM_ID,
        );

        expect(result.auditoria.flags.anomaliaDimensional).toBe(true);
      });

      it("não marca anomalia dimensional para quantidades normais", () => {
        const result = parseForensicDeterministic(
          "ARROZ 5KG",
          ROOM_ID,
        );

        expect(result.auditoria.flags.anomaliaDimensional).toBe(false);
      });

      it("remove tokens EAN/código e marca tokensIgnorados", () => {
        const result = parseForensicDeterministic(
          "7891234567890 ARROZ TIPO 1 5KG",
          ROOM_ID,
        );

        expect(result.auditoria.flags.tokensIgnorados).toBe(true);
        expect(result.auditoria.tokensRemovidos).toContain("7891234567890");
      });

      it("marca nivelTransformacao como modificacao_baixa quando remove EAN", () => {
        const result = parseForensicDeterministic(
          "7891234567890 SABONETE 100G",
          ROOM_ID,
        );

        expect(result.auditoria.flags.nivelTransformacao).toBe("modificacao_baixa");
      });

      it("marca nivelTransformacao como modificacao_baixa quando remove qty/un", () => {
        const result = parseForensicDeterministic("ARROZ 5KG", ROOM_ID);

        expect(result.auditoria.flags.nivelTransformacao).toBe("modificacao_baixa");
      });

      it("detecta sigla ambígua como marcaDeduzida", () => {
        const result = parseForensicDeterministic(
          "PRODUTO LTDA 500G",
          ROOM_ID,
        );

        expect(result.auditoria.flags.marcaDeduzida).toBe(true);
      });
    });

    describe("Relatório de Auditoria", () => {
      it("gera operações factuais", () => {
        const result = parseForensicDeterministic(
          "ARROZ TIPO 1 5KG",
          ROOM_ID,
        );

        expect(result.auditoria.operacoes.length).toBeGreaterThan(0);
        expect(
          result.auditoria.operacoes.some((op) => op.includes("Quantidade")),
        ).toBe(true);
      });

      it("preserva rawNameOriginal", () => {
        const raw = "FEIJÃO CARIOCA 1KG";
        const result = parseForensicDeterministic(raw, ROOM_ID);

        expect(result.auditoria.rawNameOriginal).toBe(raw);
      });

      it("calcula confiança factual baseada nos flags", () => {
        const clean = parseForensicDeterministic("ARROZ 5KG", ROOM_ID);
        const dirty = parseForensicDeterministic(
          "7891234567890 PRODUTO S/A 500 KG",
          ROOM_ID,
        );

        expect(clean.auditoria.confiancaFactual).toBeGreaterThan(
          dirty.auditoria.confiancaFactual,
        );
      });
    });

    describe("Cache Integration", () => {
      it("popula o cache na primeira chamada", () => {
        parseForensicDeterministic("ARROZ 5KG", ROOM_ID);

        const cached = parseForensicDeterministic("ARROZ 5KG", ROOM_ID);
        expect(cached.fromCache).toBe(true);
      });

      it("retorna resultado do cache com hitCount", () => {
        parseForensicDeterministic("ARROZ 5KG", ROOM_ID);
        const cached = parseForensicDeterministic("ARROZ 5KG", ROOM_ID);

        expect(cached.fromCache).toBe(true);
        expect(cached.auditoria.operacoes[0]).toContain("Cache hit");
      });
    });

    describe("Edge Cases", () => {
      it("nome vazio retorna resultado vazio", () => {
        const result = parseForensicDeterministic("", ROOM_ID);

        expect(result.nomeCanonico).toBe("");
        expect(result.auditoria.confiancaFactual).toBe(0.1);
      });

      it("apenas números retorna resultado vazio", () => {
        const result = parseForensicDeterministic("1234567890", ROOM_ID);

        expect(result.nomeCanonico).toBe("");
      });

      it("multiplicador composto com espaço", () => {
        const result = parseForensicDeterministic(
          "REFRIGERANTE 3 X 500ML",
          ROOM_ID,
        );

        expect(result.multiplicadorEmbalagem).toBe(3);
      });

      it("unidade desconhecida mapeia para un", () => {
        const result = parseForensicDeterministic(
          "PRODUTO 5 BARRAS",
          ROOM_ID,
        );

        expect(result.unidadeMedida).toBe("un");
      });
    });
  });

  describe("calcularConfiancaFactual", () => {
    it("retorna 1.0 para flags limpos", () => {
      const flags: ForensicAuditFlags = {
        unidadeInferida: false,
        nivelTransformacao: "nenhuma",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      };

      expect(calcularConfiancaFactual(flags)).toBe(1.0);
    });

    it("desconta -0.15 por unidadeInferida", () => {
      const flags: ForensicAuditFlags = {
        unidadeInferida: true,
        nivelTransformacao: "nenhuma",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      };

      expect(calcularConfiancaFactual(flags)).toBe(0.85);
    });

    it("desconta -0.25 por alteracao_drastica", () => {
      const flags: ForensicAuditFlags = {
        unidadeInferida: false,
        nivelTransformacao: "alteracao_drastica",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      };

      expect(calcularConfiancaFactual(flags)).toBe(0.75);
    });

    it("desconta -0.05 por modificacao_baixa", () => {
      const flags: ForensicAuditFlags = {
        unidadeInferida: false,
        nivelTransformacao: "modificacao_baixa",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      };

      expect(calcularConfiancaFactual(flags)).toBe(0.95);
    });

    it("desconta todos os flags corretamente", () => {
      const flags: ForensicAuditFlags = {
        unidadeInferida: true,
        nivelTransformacao: "alteracao_drastica",
        tokensIgnorados: true,
        marcaDeduzida: true,
        anomaliaDimensional: true,
      };

      // 1.0 - 0.15 - 0.25 - 0.10 - 0.10 - 0.15 = 0.25
      expect(calcularConfiancaFactual(flags)).toBe(0.25);
    });

    it("nunca retorna abaixo de 0.1", () => {
      const flags: ForensicAuditFlags = {
        unidadeInferida: true,
        nivelTransformacao: "alteracao_drastica",
        tokensIgnorados: true,
        marcaDeduzida: true,
        anomaliaDimensional: true,
      };

      // Mínimo garantido
      expect(calcularConfiancaFactual(flags)).toBeGreaterThanOrEqual(0.1);
    });
  });

  describe("Prompt Templates", () => {
    it("buildForensicPrompt inclui o nome bruto", () => {
      const prompt = buildForensicPrompt("ARROZ 5KG");

      expect(prompt).toContain("ARROZ 5KG");
      expect(prompt).toContain("JSON válido");
    });

    it("buildForensicPrompt inclui categorias quando fornecidas", () => {
      const prompt = buildForensicPrompt("ARROZ 5KG", ["Mercearia", "Hortifrúti"]);

      expect(prompt).toContain("Mercearia");
      expect(prompt).toContain("Hortifrúti");
    });

    it("buildForensicBatchPrompt formata múltiplos itens", () => {
      const prompt = buildForensicBatchPrompt(["ARROZ 5KG", "FEIJÃO 1KG", "ÓLEO 900ML"]);

      expect(prompt).toContain('1. "ARROZ 5KG"');
      expect(prompt).toContain('2. "FEIJÃO 1KG"');
      expect(prompt).toContain('3. "ÓLEO 900ML"');
      expect(prompt).toContain("3 objetos");
    });
  });

  describe("Forensic System Prompt", () => {
    it("contém as 5 regras de flags", () => {
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("unidadeInferida");
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("nivelTransformacao");
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("tokensIgnorados");
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("marcaDeduzida");
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("anomaliaDimensional");
    });

    it("proíbe autoavaliação", () => {
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("NÃO tente pontuar");
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("notas abstratas");
    });
  });
});
