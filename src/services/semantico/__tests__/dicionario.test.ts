import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  aoAtualizarDicionario,
  registrarAPartirDoBruto,
  atualizarOuInserirEntrada,
  obterTamanhoDaCamada1,
  obterEntradaDaCamada1,
  obterTodasAsEntradasDaCamada1,
  limparDicionario,
  limparObservadores,
  buscarPorEan,
  obterEstatisticasDoDicionario,
} from "../dicionario";
import { definirBandeira, reiniciarBandeiras } from "../bandeirasDeFuncionalidade";
import { gerarFingerprintComoTexto } from "../fingerprint";
import { limparMetricasSemanticas } from "../metricas";

describe("consultas da camada L1 do dicionario", () => {
  beforeEach(() => {
    // A camada L2 (Firestore) e desligada: aqui so se exercita o cache em memoria.
    reiniciarBandeiras();
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);
    limparDicionario();
    limparObservadores();
    limparMetricasSemanticas();
  });

  describe("obterEntradaDaCamada1", () => {
    it("devolve a entrada a partir do fingerprint", () => {
      registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");

      const entrada = obterEntradaDaCamada1(gerarFingerprintComoTexto("ARROZ TIO JOAO 5KG"));

      expect(entrada?.categoryId).toBe("graos");
    });

    it("devolve indefinido para um fingerprint desconhecido", () => {
      expect(obterEntradaDaCamada1("v1__x__inexistente__x__x")).toBeUndefined();
    });
  });

  describe("obterTodasAsEntradasDaCamada1", () => {
    it("devolve todas as entradas registradas", () => {
      registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");
      registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticinios");

      const entradas = obterTodasAsEntradasDaCamada1();

      expect(entradas).toHaveLength(2);
      expect(entradas.map((e) => e.categoryId).sort()).toEqual(["graos", "laticinios"]);
    });

    it("devolve uma lista vazia quando nada foi registrado", () => {
      expect(obterTodasAsEntradasDaCamada1()).toEqual([]);
    });
  });

  describe("obterEstatisticasDoDicionario", () => {
    it("informa o tamanho atual da camada L1", () => {
      registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");

      const estatisticas = obterEstatisticasDoDicionario();

      expect(estatisticas.l1Size).toBe(1);
    });

    it("informa o limite maximo da camada L1", () => {
      const estatisticas = obterEstatisticasDoDicionario();

      expect(estatisticas.maxL1).toBe(500);
    });
  });
});

describe("busca por EAN no dicionario", () => {
  beforeEach(() => {
    reiniciarBandeiras();
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);
    limparDicionario();
    limparObservadores();
    limparMetricasSemanticas();
  });

  it("encontra a entrada cujo EAN foi registrado", async () => {
    const entrada = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");
    atualizarOuInserirEntrada({ ...entrada, eans: ["7891000315507"] });

    const encontrada = await buscarPorEan("7891000315507");

    expect(encontrada?.categoryId).toBe("graos");
  });

  it("ignora os separadores do EAN informado", async () => {
    const entrada = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");
    atualizarOuInserirEntrada({ ...entrada, eans: ["7891000315507"] });

    const encontrada = await buscarPorEan("78910-00315-507");

    expect(encontrada?.categoryId).toBe("graos");
  });

  it("devolve nulo para um EAN desconhecido", async () => {
    const encontrada = await buscarPorEan("0000000000000");

    expect(encontrada).toBeNull();
  });

  it("devolve nulo para um EAN curto demais", async () => {
    const encontrada = await buscarPorEan("1234");

    expect(encontrada).toBeNull();
  });
});

describe("atualizarOuInserirEntrada", () => {
  beforeEach(() => {
    reiniciarBandeiras();
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);
    limparDicionario();
    limparObservadores();
    limparMetricasSemanticas();
  });

  it("sobrescreve uma entrada heuristica", () => {
    const heuristica = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos");

    const atualizada = atualizarOuInserirEntrada({ ...heuristica, categoryId: "mercearia" });

    expect(atualizada.categoryId).toBe("mercearia");
    expect(obterEntradaDaCamada1(heuristica.canonicalFingerprint)?.categoryId).toBe("mercearia");
  });

  it("preserva uma entrada ja revisada", () => {
    const revisada = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos", "manual", true);

    const atualizada = atualizarOuInserirEntrada({ ...revisada, categoryId: "mercearia", source: "manual" });

    expect(atualizada.categoryId).toBe("graos");
  });

  it("preserva uma entrada manual contra uma atualizacao automatica", () => {
    const manual = registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Graos", "manual", false);

    const atualizada = atualizarOuInserirEntrada({ ...manual, categoryId: "mercearia", source: "heuristic" });

    expect(atualizada.categoryId).toBe("graos");
  });

  it("insere uma entrada que ainda nao existe na camada L1", () => {
    const entrada = registrarAPartirDoBruto("FEIJAO CARIOCA 1KG", "graos", "Graos");
    limparDicionario();

    const atualizada = atualizarOuInserirEntrada(entrada);

    expect(obterTamanhoDaCamada1()).toBe(1);
    expect(atualizada.categoryId).toBe("graos");
  });

  it("notifica os observadores da atualizacao", () => {
    const entrada = registrarAPartirDoBruto("FEIJAO CARIOCA 1KG", "graos", "Graos");
    const observador = vi.fn();
    aoAtualizarDicionario(observador);

    atualizarOuInserirEntrada({ ...entrada, categoryId: "mercearia" });

    expect(observador).toHaveBeenCalledTimes(1);
  });
});
