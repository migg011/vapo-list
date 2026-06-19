import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  parseForensicDeterministic,
  calcularConfiancaFactual,
  generateDeterministicId,
  generateBatchDeterministicIds,
  validateBatchSize,
  generateFallbackItems,
} from "../forensicPipeline";
import {
  buildForensicPrompt,
  buildForensicBatchPrompt,
  FORENSIC_NORMALIZATION_SYSTEM_PROMPT,
  inferirNicho,
} from "../forensicPrompt";
import type { ForensicAuditFlags, BatchPromptInput } from "../forensicTypes";

const ROOM_ID = "test-room-forensic";

function makeSingleInput(rawName: string, accessKey = "00000000000000000000000000000000000000000000"): BatchPromptInput {
  return {
    estabelecimento: { nome: "Test Store" },
    itens: [{ deterministicId: `test::${rawName}`, rawName }],
    accessKey,
  };
}

function makeMultiInput(rawNames: string[], accessKey = "00000000000000000000000000000000000000000000"): BatchPromptInput {
  return {
    estabelecimento: { nome: "Test Store" },
    itens: rawNames.map((rawName, i) => ({
      deterministicId: `test::${rawName}::${i}`,
      rawName,
    })),
    accessKey,
  };
}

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
      const input = makeSingleInput("ARROZ 5KG");
      const prompt = buildForensicPrompt(input);

      expect(prompt).toContain("ARROZ 5KG");
      expect(prompt).toContain("JSON");
    });

    it("buildForensicPrompt inclui deterministicId", () => {
      const input = makeSingleInput("ARROZ 5KG");
      const prompt = buildForensicPrompt(input);

      expect(prompt).toContain("test::ARROZ 5KG");
    });

    it("buildForensicPrompt inclui contexto comercial", () => {
      const input = makeSingleInput("ARROZ 5KG");
      const prompt = buildForensicPrompt(input);

      expect(prompt).toContain("Test Store");
    });

    it("buildForensicBatchPrompt formata múltiplos itens", () => {
      const input = makeMultiInput(["ARROZ 5KG", "FEIJÃO 1KG", "ÓLEO 900ML"]);
      const prompt = buildForensicBatchPrompt(input);

      expect(prompt).toContain("ARROZ 5KG");
      expect(prompt).toContain("FEIJÃO 1KG");
      expect(prompt).toContain("ÓLEO 900ML");
      expect(prompt).toContain("3 itens");
    });

    it("buildForensicBatchPrompt inclui cabeçalho contextual", () => {
      const input: BatchPromptInput = {
        estabelecimento: {
          nome: "Supermercado Teste",
          cnpj: "11222333000181",
          nichoEstimado: "supermercado",
        },
        itens: [{ deterministicId: "det1", rawName: "ARROZ 5KG" }],
        accessKey: "00000000000000000000000000000000000000000000",
      };
      const prompt = buildForensicBatchPrompt(input);

      expect(prompt).toContain("Supermercado Teste");
      expect(prompt).toContain("11222333000181");
      expect(prompt).toContain("supermercado");
    });

    it("buildForensicBatchPrompt inclui categorias disponíveis", () => {
      const input: BatchPromptInput = {
        estabelecimento: { nome: "Test" },
        itens: [{ deterministicId: "det1", rawName: "ARROZ 5KG" }],
        categoriasDisponiveis: ["mercearia", "hortifruti"],
        accessKey: "00000000000000000000000000000000000000000000",
      };
      const prompt = buildForensicBatchPrompt(input);

      expect(prompt).toContain("mercearia");
      expect(prompt).toContain("hortifruti");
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
    });

    it("contém regras de deterministicId", () => {
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("deterministicId");
    });

    it("contém regras de inviolabilidade de tamanho do lote", () => {
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("N_entrada");
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("N_saída");
    });

    it("contém protocolo de falha elegante", () => {
      expect(FORENSIC_NORMALIZATION_SYSTEM_PROMPT).toContain("FALHA ELEGANTE");
    });
  });

  describe("generateDeterministicId", () => {
    it("gera deterministicId no formato sha256::<hex>", async () => {
      const detId = await generateDeterministicId("35230300000000000000550000000000000000000000", "ARROZ 5KG", 0);

      expect(detId).toMatch(/^sha256::[0-9a-f]{64}$/);
    });

    it("é determinístico: mesma entrada gera mesmo id", async () => {
      const accessKey = "35230300000000000000550000000000000000000000";
      const rawName = "ARROZ TIPO 1 5KG";

      const id1 = await generateDeterministicId(accessKey, rawName, 0);
      const id2 = await generateDeterministicId(accessKey, rawName, 0);

      expect(id1).toBe(id2);
    });

    it("id diferente para mesmo rawName com index diferente", async () => {
      const accessKey = "35230300000000000000550000000000000000000000";
      const rawName = "ARROZ 5KG";

      const id0 = await generateDeterministicId(accessKey, rawName, 0);
      const id1 = await generateDeterministicId(accessKey, rawName, 1);

      expect(id0).not.toBe(id1);
    });

    it("id diferente para mesma accessKey com rawName diferente", async () => {
      const accessKey = "35230300000000000000550000000000000000000000";

      const id1 = await generateDeterministicId(accessKey, "ARROZ 5KG", 0);
      const id2 = await generateDeterministicId(accessKey, "FEIJÃO 1KG", 0);

      expect(id1).not.toBe(id2);
    });

    it("usa fallback hash em ambiente sem Web Crypto", async () => {
      vi.stubGlobal("crypto", undefined);

      const detId = await generateDeterministicId("35230300000000000000550000000000000000000000", "ARROZ 5KG", 0);
      expect(detId).toMatch(/^sha256::fallback_/);

      vi.unstubAllGlobals();
    });
  });

  describe("generateBatchDeterministicIds", () => {
    it("gera deterministicIds para todos os itens", async () => {
      const items = ["ARROZ 5KG", "FEIJÃO 1KG", "ÓLEO 900ML"];
      const result = await generateBatchDeterministicIds("00000000000000000000000000000000000000000000", items);

      expect(result).toHaveLength(3);
      expect(result[0].rawName).toBe("ARROZ 5KG");
      expect(result[1].rawName).toBe("FEIJÃO 1KG");
      expect(result[2].rawName).toBe("ÓLEO 900ML");

      result.forEach((item) => {
        expect(item.deterministicId).toMatch(/^sha256::/);
      });
    });

    it("cada deterministicId é único", async () => {
      const items = ["ARROZ 5KG", "ARROZ 5KG", "ARROZ 5KG"];
      const result = await generateBatchDeterministicIds("00000000000000000000000000000000000000000000", items);

      const ids = new Set(result.map((r) => r.deterministicId));
      expect(ids.size).toBe(3);
    });
  });

  describe("validateBatchSize", () => {
    it("retorna isValid true quando tamanhos coincidem", () => {
      const sent = ["id1", "id2", "id3"];
      const received = ["id1", "id2", "id3"];

      const result = validateBatchSize(sent, received);

      expect(result.isValid).toBe(true);
      expect(result.sentCount).toBe(3);
      expect(result.receivedCount).toBe(3);
      expect(result.missingIds).toEqual([]);
      expect(result.extraIds).toEqual([]);
    });

    it("retorna isValid true quando ordem difere mas ids batem", () => {
      const sent = ["id1", "id2", "id3"];
      const received = ["id3", "id1", "id2"];

      const result = validateBatchSize(sent, received);

      expect(result.isValid).toBe(true);
    });

    it("detecta itens faltantes na resposta", () => {
      const sent = ["id1", "id2", "id3"];
      const received = ["id1", "id2"];

      const result = validateBatchSize(sent, received);

      expect(result.isValid).toBe(false);
      expect(result.missingIds).toEqual(["id3"]);
    });

    it("detecta itens extras na resposta", () => {
      const sent = ["id1", "id2"];
      const received = ["id1", "id2", "id3", "id4"];

      const result = validateBatchSize(sent, received);

      expect(result.isValid).toBe(false);
      expect(result.extraIds).toEqual(["id3", "id4"]);
    });

    it("detecta simultaneamente faltantes e extras", () => {
      const sent = ["id1", "id2", "id3"];
      const received = ["id2", "id4", "id5"];

      const result = validateBatchSize(sent, received);

      expect(result.isValid).toBe(false);
      expect(result.missingIds).toEqual(["id1", "id3"]);
      expect(result.extraIds).toEqual(["id4", "id5"]);
    });
  });

  describe("generateFallbackItems", () => {
    it("cria item de fallback para cada deterministicId faltante", () => {
      const missing = ["det1", "det2"];
      const items = generateFallbackItems(missing);

      expect(items).toHaveLength(2);
      expect(items[0].deterministicId).toBe("det1");
      expect(items[1].deterministicId).toBe("det2");
    });

    it("fallback item é marcado como alteracao_drastica", () => {
      const items = generateFallbackItems(["det1"]);

      expect(items[0].auditoria.flags.nivelTransformacao).toBe("alteracao_drastica");
      expect(items[0].auditoria.flags.unidadeInferida).toBe(true);
      expect(items[0].auditoria.flags.tokensIgnorados).toBe(true);
    });

    it("fallback item usa valores default seguros", () => {
      const items = generateFallbackItems(["det1"]);

      expect(items[0].nomeCanonico).toBe("");
      expect(items[0].quantidade).toBe(1);
      expect(items[0].unidadeMedida).toBe("un");
      expect(items[0].multiplicadorEmbalagem).toBe(1);
      expect(items[0].categoriaMercado).toBe("outros");
    });

    it("retorna array vazio para lista vazia", () => {
      const items = generateFallbackItems([]);
      expect(items).toEqual([]);
    });
  });

  describe("inferirNicho", () => {
    it("retorna supermercado para nomes com supermercado", () => {
      expect(inferirNicho("Supermercado ABC")).toBe("supermercado");
    });

    it("retorna farmacia para nomes com farmacia", () => {
      expect(inferirNicho("Drogaria XYZ")).toBe("farmacia");
    });

    it("retorna undefined para nome desconhecido", () => {
      expect(inferirNicho("Loja Aleatória")).toBeUndefined();
    });

    it("retorna undefined para nome vazio", () => {
      expect(inferirNicho("")).toBeUndefined();
    });

    it("ignora acentos na inferência", () => {
      expect(inferirNicho("Farmácia Popular")).toBe("farmacia");
    });
  });
});
