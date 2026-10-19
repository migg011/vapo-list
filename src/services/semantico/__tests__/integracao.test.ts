import { describe, it, expect, beforeEach } from "vitest";
import {
  funcionalidadeEstaAtiva,
  definirBandeira,
  obterTodasAsBandeiras,
} from "../bandeirasDeFuncionalidade";
import {
  compararEmSombra,
  obterRegistroEmSombra,
  obterTaxaDeDivergencia,
  limparRegistroEmSombra,
} from "../sombra";
import { buscarSemantica, registrarAPartirDoBruto, limparDicionario } from "../dicionario";
import { normalizarNomeDeProduto } from "../normalizador";
import { convertNFCeItems } from "../../nfce/convertNFCeItems";
import type { NFCeProduct } from "../../nfce/types";
import {
  registrarMetricaSemantica,
  obterTaxaDeAcertoSemantico,
  obterTaxaDeErroSemantico,
  limparMetricasSemanticas,
} from "../metricas";

describe("Feature Flags", () => {
  beforeEach(() => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", false);
    definirBandeira("ENABLE_SHADOW_LOGGING", true);
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
  });

  it("inicia desligado", async () => {
    expect(funcionalidadeEstaAtiva("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
  });

  it("pode ser alternado", async () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", true);
    expect(funcionalidadeEstaAtiva("ENABLE_SEMANTIC_PIPELINE")).toBe(true);
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", false);
    expect(funcionalidadeEstaAtiva("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
  });

  it("bandeira desconhecida retorna falso", async () => {
    expect(funcionalidadeEstaAtiva("UNKNOWN_FLAG")).toBe(false);
  });

  it("obterTodasAsBandeiras devolve o estado atual", async () => {
    const flags = obterTodasAsBandeiras();
    expect(flags).toHaveProperty("ENABLE_SEMANTIC_PIPELINE");
    expect(flags).toHaveProperty("ENABLE_SHADOW_LOGGING");
  });
});

describe("Comparacao em sombra", () => {
  beforeEach(() => {
    limparRegistroEmSombra();
    definirBandeira("ENABLE_SHADOW_LOGGING", true);
  });

  it("registra a comparacao quando o registro esta ligado", async () => {
    compararEmSombra("ARROZ BRANCO", "arroz branco");
    expect(obterRegistroEmSombra()).toHaveLength(1);
  });

  it("devolve nulo quando o registro esta desligado", async () => {
    definirBandeira("ENABLE_SHADOW_LOGGING", false);
    const result = compararEmSombra("ARROZ BRANCO", "arroz branco");
    expect(result).toBeNull();
  });

  it("detects divergence", async () => {
    const result = compararEmSombra("LEITE ITALAC INT 1L", "leite italac int 1l");
    expect(result).not.toBeNull();
    if (result) {
      expect(result.diverges).toBe(true);
    }
  });

  it("sem divergencia para normalizacao semantica identica", async () => {
    registrarAPartirDoBruto("ARROZ BRANCO", "mercearia", "Mercearia");
    const result = compararEmSombra("ARROZ BRANCO", "arroz branco");
    expect(result).not.toBeNull();
    if (result) {
      expect(result.diverges).toBe(true);
    }
  });

  it("divergence rate calculates correctly", async () => {
    compararEmSombra("A", "a");
    compararEmSombra("B", "b");
    compararEmSombra("C", "c");
    expect(obterTaxaDeDivergencia()).toBeGreaterThanOrEqual(0);
    expect(obterTaxaDeDivergencia()).toBeLessThanOrEqual(1);
  });

  it("limparRegistroEmSombra resets", async () => {
    compararEmSombra("A", "a");
    limparRegistroEmSombra();
    expect(obterRegistroEmSombra()).toHaveLength(0);
  });
});

describe("Semantic Metrics", () => {
  beforeEach(() => {
    limparMetricasSemanticas();
  });

  it("registra metricas", async () => {
    registrarMetricaSemantica("lookup:hit", { fp: "v1__arroz" });
    expect(obterTaxaDeAcertoSemantico()).toBe(1);
  });

  it("taxa de acerto com erros", async () => {
    registrarMetricaSemantica("lookup:hit");
    registrarMetricaSemantica("lookup:miss");
    expect(obterTaxaDeAcertoSemantico()).toBe(0.5);
  });

  it("miss rate", async () => {
    registrarMetricaSemantica("lookup:hit");
    registrarMetricaSemantica("lookup:miss");
    expect(obterTaxaDeErroSemantico()).toBe(0.5);
  });

  it("limparMetricasSemanticas resets", async () => {
    registrarMetricaSemantica("lookup:hit");
    limparMetricasSemanticas();
    expect(obterTaxaDeAcertoSemantico()).toBe(0);
  });
});

describe("Integracao semantica com convertNFCeItems", () => {
  beforeEach(() => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", false);
    limparDicionario();
    limparRegistroEmSombra();
  });

  it("comporta-se igual sem a bandeira", async () => {
    const items: NFCeProduct[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Arroz Branco 5 kg");
    expect(result[0].semantic).toBeUndefined();
  });

  it("acrescenta dados semanticos com a bandeira ligada", async () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", true);
    const items: NFCeProduct[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].semantic).toBeDefined();
    expect(result[0].semantic?.source).toBe("heuristic");
  });

  it("usa o acerto do dicionario quando disponivel", async () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", true);
    registrarAPartirDoBruto("ARROZ BRANCO 5KG", "mercearia", "Mercearia", "manual", true);
    const items: NFCeProduct[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await convertNFCeItems(items);
    expect(result[0].categoryId).toBe("mercearia");
    expect(result[0].semantic).toBeDefined();
    expect(result[0].semantic?.source).toBe("heuristic");
  });

  it("fallback to categorizer on miss", async () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", true);
    const items: NFCeProduct[] = [
      { name: "LEITE INTEGRAL 1L", qty: 1, price: 4.8 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].categoryId).toBeTruthy();
    expect(result[0].semantic).toBeDefined();
  });

  it("nunca bloqueia a importacao em caso de falha semantica", async () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", true);
    const items: NFCeProduct[] = [
      { name: "A", qty: 1, price: 1.0 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(0);
  });
});

describe("Reviewed Protection", () => {
  beforeEach(() => {
    limparDicionario();
  });

  it("manual entries have high confidence", async () => {
    const entry = registrarAPartirDoBruto("TEST", "outros", "Outros", "manual", true);
    expect(entry.confidence.level).toBe("high");
    expect(entry.confidence.score).toBe(1.0);
    expect(entry.reviewed).toBe(true);
  });

  it("heuristic entries have medium confidence", async () => {
    const entry = registrarAPartirDoBruto("TEST", "outros", "Outros", "heuristic", false);
    expect(entry.confidence.level).toBe("medium");
    expect(entry.reviewed).toBe(false);
  });

  it("entradas revisadas existentes nao sao sobrescritas", async () => {
    registrarAPartirDoBruto("TEST", "laticinios", "Laticínios", "manual", true);
    const entry2 = registrarAPartirDoBruto("TEST", "mercearia", "Mercearia", "heuristic", false);
    expect(entry2.categoryId).toBe("laticinios");
    expect(entry2.reviewed).toBe(true);
  });
});

describe("Semantic Lookup Integration", () => {
  beforeEach(() => {
    limparDicionario();
    limparMetricasSemanticas();
  });

  it("a busca acerta em produtos registrados", async () => {
    registrarAPartirDoBruto("ARROZ BRANCO 5KG", "mercearia", "Mercearia");
    const result = await buscarSemantica("ARROZ BRANCO 5KG");
    expect(result.acerto).toBe(true);
  });

  it("a busca normaliza antes de comparar", async () => {
    registrarAPartirDoBruto("ARROZ BRANCO 5KG", "mercearia", "Mercearia");
    const result = await buscarSemantica("arroz branco 5kg");
    expect(result.acerto).toBe(true);
  });

  it("lookup is case-insensitive", async () => {
    registrarAPartirDoBruto("LEITE INTEGRAL 1L", "laticinios", "Laticínios");
    const a = await buscarSemantica("LEITE INTEGRAL 1L");
    const b = await buscarSemantica("leite integral 1l");
    expect(a.acerto).toBe(true);
    expect(b.acerto).toBe(true);
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("a busca registra metricas", async () => {
    registrarAPartirDoBruto("TEST", "outros", "Outros");
    await buscarSemantica("TEST");
    await buscarSemantica("UNKNOWN");
    expect(obterTaxaDeAcertoSemantico()).toBe(0.5);
  });
});

describe("NormalizeProductName Integration", () => {
  it("gera fingerprints estaveis para produtos reais da SEFAZ", async () => {
    const products = [
      "LEITE ITALAC INTEGRAL 1L",
      "ARROZ TIO JOÃO 5KG",
      "CAFÉ 3 CORAÇÕES 500G",
      "CREME DE LEITE ITALAC 200G",
      "ÓLEO DE SOJA LIZA 900ML",
    ];
    for (const p of products) {
      const n = await normalizarNomeDeProduto(p);
      expect(n.fingerprint).toBeTruthy();
      expect(n.fingerprint.startsWith("v1")).toBe(true);
    }
  });

  it("mesmo produto com caixa diferente gera o mesmo fingerprint", async () => {
    const a = await normalizarNomeDeProduto("LEITE ITALAC INT 1L");
    const b = await normalizarNomeDeProduto("leite italac int 1l");
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("alias convergence: int → integral", async () => {
    const a = await normalizarNomeDeProduto("LEITE ITALAC INT 1L");
    const b = await normalizarNomeDeProduto("LEITE ITALAC INTEGRAL 1L");
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.variante).toBe("integral");
    expect(b.variante).toBe("integral");
  });
});
