import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  ehChaveDeAcessoDuplicada,
  registrarDocumentoDaNfce,
  atualizarMetadadosDaNfce,
  dataDeEmissaoPelaChaveDeAcesso,
  registrarLoteDeImportacao,
  obterLotesPelaChaveDeAcesso,
  obterDocumentoDaNfce,
  listarDocumentosDaNfce,
  removerDocumentoDaNfce,
} from "../registro";

const ROOM_ID = "test-room-registry";
const VALID_KEY = "12345678901234567890123456789012345678901234";
const VALID_KEY_2 = "98765432109876543210987654321098765432109876";

function clearTestData() {
  localStorage.removeItem(`vapo_nfce_registry:${ROOM_ID}`);
  localStorage.removeItem(`vapo_nfce_batch:${ROOM_ID}`);
}

describe("NFC-e Registry", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("ehChaveDeAcessoDuplicada", () => {
    it("devolve isDuplicate falso quando não há registros", () => {
      const result = ehChaveDeAcessoDuplicada(ROOM_ID, VALID_KEY);
      expect(result.isDuplicate).toBe(false);
    });

    it("devolve isDuplicate falso para chave inválida", () => {
      const result = ehChaveDeAcessoDuplicada(ROOM_ID, "123");
      expect(result.isDuplicate).toBe(false);
    });

    it("devolve isDuplicate falso para chave vazia", () => {
      const result = ehChaveDeAcessoDuplicada(ROOM_ID, "");
      expect(result.isDuplicate).toBe(false);
    });

    it("devolve isDuplicate verdadeiro quando a chave já foi registrada", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = ehChaveDeAcessoDuplicada(ROOM_ID, VALID_KEY);
      expect(result.isDuplicate).toBe(true);
      if (result.isDuplicate) {
        expect(result.existing.accessKey).toBe(VALID_KEY);
        expect(result.existing.state).toBe("SP");
        expect(result.existing.itemCount).toBe(5);
      }
    });

    it("retorna existingItemCount correto baseado nos lotes", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item1", "item2", "item3"]);
      registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item4", "item5"]);

      const result = ehChaveDeAcessoDuplicada(ROOM_ID, VALID_KEY);
      expect(result.isDuplicate).toBe(true);
      if (result.isDuplicate) {
        expect(result.existingItemCount).toBe(5);
      }
    });
  });

  describe("registrarDocumentoDaNfce", () => {
    it("registra uma nova NFC-e com sucesso", () => {
      const result = registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.document.accessKey).toBe(VALID_KEY);
        expect(result.document.state).toBe("SP");
        expect(result.document.stateName).toBe("São Paulo");
        expect(result.document.qrUrl).toBe("https://example.com");
        expect(result.document.itemCount).toBe(5);
        expect(result.document.importedAt).toBeTypeOf("number");
        expect(result.isUpdate).toBe(false);
      }
    });

    it("devolve erro para chave de acesso inválida", () => {
      const result = registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: "123",
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("inválida");
      }
    });

    it("atualiza metadados quando a chave já existe", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 8,
        purchaseDate: "2026-04-15",
        storeName: "Supermercado XYZ",
        totalValue: 150.5,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.isUpdate).toBe(true);
        expect(result.document.itemCount).toBe(8);
        expect(result.document.purchaseDate).toBe("2026-04-15");
        expect(result.document.storeName).toBe("Supermercado XYZ");
        expect(result.document.totalValue).toBe(150.5);
        expect(result.document.updatedAt).toBeTypeOf("number");
      }
    });

    it("preserva o importedAt original em atualizações", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const firstDoc = obterDocumentoDaNfce(ROOM_ID, VALID_KEY);
      const firstImportedAt = firstDoc?.importedAt;

      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 10,
      });

      const updatedDoc = obterDocumentoDaNfce(ROOM_ID, VALID_KEY);
      expect(updatedDoc?.importedAt).toBe(firstImportedAt);
    });
  });

  describe("atualizarMetadadosDaNfce", () => {
    it("atualiza purchaseDate e storeName", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = atualizarMetadadosDaNfce(ROOM_ID, VALID_KEY, {
        purchaseDate: "2026-04-15",
        storeName: "Supermercado XYZ",
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.document.purchaseDate).toBe("2026-04-15");
        expect(result.document.storeName).toBe("Supermercado XYZ");
      }
    });

    it("devolve erro quando a chave não existe", () => {
      const result = atualizarMetadadosDaNfce(ROOM_ID, VALID_KEY, {
        purchaseDate: "2026-04-15",
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("não encontrada");
      }
    });

    it("devolve erro para chave inválida", () => {
      const result = atualizarMetadadosDaNfce(ROOM_ID, "123", {
        purchaseDate: "2026-04-15",
      });

      expect(result.ok).toBe(false);
    });
  });

  describe("registrarLoteDeImportacao", () => {
    it("registra um lote com batchId gerado", () => {
      const batch = registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item1", "item2"]);
      expect(batch.batchId).toContain("batch-");
      expect(batch.accessKey).toBe(VALID_KEY);
      expect(batch.itemCount).toBe(2);
      expect(batch.itemIds).toEqual(["item1", "item2"]);
      expect(batch.createdAt).toBeTypeOf("number");
    });

    it("o lote é recuperável por getBatchesByAccessKey", () => {
      registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item1", "item2"]);
      registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item3"]);
      registrarLoteDeImportacao(ROOM_ID, VALID_KEY_2, ["item4"]);

      const lotes = obterLotesPelaChaveDeAcesso(ROOM_ID, VALID_KEY);
      expect(lotes).toHaveLength(2);
      expect(lotes[0].itemIds).toEqual(["item1", "item2"]);
      expect(lotes[1].itemIds).toEqual(["item3"]);
    });
  });

  describe("getNFCeDocument", () => {
    it("devolve nulo quando não existe", () => {
      expect(obterDocumentoDaNfce(ROOM_ID, VALID_KEY)).toBeNull();
    });

    it("retorna o documento registrado", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "MG",
        stateName: "Minas Gerais",
        qrUrl: "https://example.com/mg",
        itemCount: 3,
      });

      const doc = obterDocumentoDaNfce(ROOM_ID, VALID_KEY);
      expect(doc).not.toBeNull();
      expect(doc?.state).toBe("MG");
      expect(doc?.stateName).toBe("Minas Gerais");
    });
  });

  describe("listNFCeDocuments", () => {
    it("devolve array vazio quando não há registros", () => {
      expect(listarDocumentosDaNfce(ROOM_ID)).toEqual([]);
    });

    it("retorna documentos ordenados por importedAt desc", () => {
      // Relógio controlado: a ordenação depende de importedAt, e dormir 15ms
      // para "garantir" timestamps diferentes era flake (timer de máquina
      // carregada/relógio grosseiro). Com Date.now incremental o teste fica
      // determinístico e instantâneo.
      let agora = 1_700_000_000_000;
      const relogio = vi.spyOn(Date, "now").mockImplementation(() => agora);
      try {
        registrarDocumentoDaNfce(ROOM_ID, {
          accessKey: VALID_KEY,
          state: "SP",
          stateName: "São Paulo",
          qrUrl: "https://example.com/1",
          itemCount: 1,
        });

        agora += 1;

        registrarDocumentoDaNfce(ROOM_ID, {
          accessKey: VALID_KEY_2,
          state: "MG",
          stateName: "Minas Gerais",
          qrUrl: "https://example.com/2",
          itemCount: 2,
        });
      } finally {
        relogio.mockRestore();
      }

      const docs = listarDocumentosDaNfce(ROOM_ID);
      expect(docs).toHaveLength(2);
      expect(docs[0].accessKey).toBe(VALID_KEY_2); // Mais recente primeiro
      expect(docs[1].accessKey).toBe(VALID_KEY);
    });
  });

  describe("removeNFCeDocument", () => {
    it("remove documento e seus lotes", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });
      registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item1", "item2"]);

      expect(obterDocumentoDaNfce(ROOM_ID, VALID_KEY)).not.toBeNull();
      expect(obterLotesPelaChaveDeAcesso(ROOM_ID, VALID_KEY)).toHaveLength(1);

      const removed = removerDocumentoDaNfce(ROOM_ID, VALID_KEY);
      expect(removed).toBe(true);
      expect(obterDocumentoDaNfce(ROOM_ID, VALID_KEY)).toBeNull();
      expect(obterLotesPelaChaveDeAcesso(ROOM_ID, VALID_KEY)).toHaveLength(0);
    });

    it("devolve falso quando a chave não existe", () => {
      expect(removerDocumentoDaNfce(ROOM_ID, VALID_KEY)).toBe(false);
    });
  });

  describe("Isolamento entre salas", () => {
    const ROOM_2 = "test-room-registry-2";

    beforeEach(() => {
      localStorage.removeItem(`vapo_nfce_registry:${ROOM_2}`);
      localStorage.removeItem(`vapo_nfce_batch:${ROOM_2}`);
    });

    it("os registros são isolados por roomId", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      expect(ehChaveDeAcessoDuplicada(ROOM_ID, VALID_KEY).isDuplicate).toBe(true);
      expect(ehChaveDeAcessoDuplicada(ROOM_2, VALID_KEY).isDuplicate).toBe(false);
    });

    it("os lotes são isolados por roomId", () => {
      registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item1"]);
      registrarLoteDeImportacao(ROOM_2, VALID_KEY, ["item2", "item3"]);

      expect(obterLotesPelaChaveDeAcesso(ROOM_ID, VALID_KEY)).toHaveLength(1);
      expect(obterLotesPelaChaveDeAcesso(ROOM_2, VALID_KEY)).toHaveLength(1);
    });
  });

  describe("Persistência", () => {
    it("dados sobrevivem a reload do localStorage", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      // Simula reload: limpa cache do módulo recarregando
      const raw = localStorage.getItem(`vapo_nfce_registry:${ROOM_ID}`);
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw!);
      expect(parsed[VALID_KEY].state).toBe("SP");
    });
  });

  describe("dataDeEmissaoPelaChaveDeAcesso", () => {
    // Layout da chave: "12" = UF, "26" = ano, "01" = mês; os 38 dígitos de
    // "1" complementam os 44 do padrão sem interferir nos campos lidos.
    const CAUDA_DE_44 = "1".repeat(38);
    const CHAVE_COM_EMISSAO = "122601" + CAUDA_DE_44;

    it("deriva o mês de emissão dos dígitos 3 a 6 da chave", () => {
      expect(dataDeEmissaoPelaChaveDeAcesso(CHAVE_COM_EMISSAO)).toBe("2026-01");
    });

    it("recusa chave que não tem 44 dígitos", () => {
      expect(dataDeEmissaoPelaChaveDeAcesso("12260")).toBeNull();
      expect(dataDeEmissaoPelaChaveDeAcesso("")).toBeNull();
    });

    it("recusa mês fora do intervalo", () => {
      // "131213": UF "13", ano "12", mês "13" — o décimo terceiro mês não existe.
      const chaveComMes13 = "131213" + CAUDA_DE_44;
      expect(dataDeEmissaoPelaChaveDeAcesso(chaveComMes13)).toBeNull();
    });

    it("recusa ano anterior ao layout de 44 dígitos (2006)", () => {
      // "120512": UF "12", ano "05", mês "12" — a NF-e de 44 dígitos não anterior.
      const chaveComAno05 = "120512" + CAUDA_DE_44;
      expect(dataDeEmissaoPelaChaveDeAcesso(chaveComAno05)).toBeNull();
    });
  });

  describe("atualizarMetadadosDaNfce (contagem de itens)", () => {
    it("atualiza a contagem de itens junto com os metadados", () => {
      registrarDocumentoDaNfce(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = atualizarMetadadosDaNfce(ROOM_ID, VALID_KEY, {
        itemCount: 12,
        totalValue: 98.7,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.document.itemCount).toBe(12);
        expect(result.document.totalValue).toBe(98.7);
      }
    });
  });

  describe("registry corrompido", () => {
    it("descarta o JSON corrompido, registra a degradação e reconstrói vazio", () => {
      const spyDoWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        localStorage.setItem(`vapo_nfce_registry:${ROOM_ID}`, "{ não sou json válido");

        expect(ehChaveDeAcessoDuplicada(ROOM_ID, VALID_KEY)).toEqual({ isDuplicate: false });

        // A chamada anterior lê o registry corrompido: a degradação fica
        // visível em console.warn e a chave é removida do storage para o
        // estado não ficar meia-tombado.
        const avisosDoRegistry = spyDoWarn.mock.calls
          .map((chamada) => String(chamada[0]))
          .filter((texto) => texto.includes("[NFCeRegistry]"));
        expect(avisosDoRegistry.length).toBeGreaterThan(0);
        expect(localStorage.getItem(`vapo_nfce_registry:${ROOM_ID}`)).toBeNull();
      } finally {
        spyDoWarn.mockRestore();
      }
    });

    it("descarta lotes corrompidos e reconstrói vazio", () => {
      const spyDoWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        localStorage.setItem(`vapo_nfce_batch:${ROOM_ID}`, "não-json");

        registrarLoteDeImportacao(ROOM_ID, VALID_KEY, ["item1"]);

        const avisosDoRegistry = spyDoWarn.mock.calls
          .map((chamada) => String(chamada[0]))
          .filter((texto) => texto.includes("[NFCeRegistry]"));
        expect(avisosDoRegistry.length).toBeGreaterThan(0);
      } finally {
        spyDoWarn.mockRestore();
      }
    });
  });
});
