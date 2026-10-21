import { describe, it, expect, beforeEach, vi } from "vitest";

// A fronteira do Firestore é mockada: sem isso o teste dependia de rede
// real (AGENTS §10 — "nunca depender de ambiente online") e podia estourar
// o tempo limite quando a máquina estava carregada.
vi.mock("@/biblioteca/firebase", () => ({
  obterFirestore: () => ({}),
  db: {},
}));

vi.mock("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  setDoc: vi.fn(async () => {}),
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
  serverTimestamp: () => "SERVER_TS",
}));

import {
  funcionalidadeEstaAtiva,
  definirBandeira,
  obterTodasAsBandeiras,
} from "../bandeirasDeFuncionalidade";
import { buscarSemantica, registrarAPartirDoBruto, limparDicionario } from "../dicionario";
import { normalizarNomeDeProduto } from "../normalizador";
import { converterItensDaNfce } from "../../nfce/converterItensDaNfce";
import type { ProdutoDaNfce } from "../../nfce/tipos";
import {
  registrarMetricaSemantica,
  obterTaxaDeAcertoSemantico,
  obterTaxaDeErroSemantico,
  limparMetricasSemanticas,
} from "../metricas";

describe("Feature Flags", () => {
  beforeEach(() => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", false);
    definirBandeira("HABILITAR_DICIONARIO_NO_FIRESTORE", false);
  });

  it("inicia desligado", async () => {
    expect(funcionalidadeEstaAtiva("HABILITAR_PIPELINE_SEMANTICO")).toBe(false);
  });

  it("pode ser alternado", async () => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", true);
    expect(funcionalidadeEstaAtiva("HABILITAR_PIPELINE_SEMANTICO")).toBe(true);
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", false);
    expect(funcionalidadeEstaAtiva("HABILITAR_PIPELINE_SEMANTICO")).toBe(false);
  });

  it("bandeira desconhecida retorna falso", async () => {
    expect(funcionalidadeEstaAtiva("UNKNOWN_FLAG")).toBe(false);
  });

  it("obterTodasAsBandeiras devolve o estado atual", async () => {
    const flags = obterTodasAsBandeiras();
    expect(flags).toHaveProperty("HABILITAR_PIPELINE_SEMANTICO");
    expect(flags).toHaveProperty("HABILITAR_DICIONARIO_NO_FIRESTORE");
  });
});

describe("Semantic Metrics", () => {
  beforeEach(() => {
    limparMetricasSemanticas();
  });

  it("registra metricas", async () => {
    registrarMetricaSemantica("consulta:acerto", { fp: "v1__arroz" });
    expect(obterTaxaDeAcertoSemantico()).toBe(1);
  });

  it("taxa de acerto com erros", async () => {
    registrarMetricaSemantica("consulta:acerto");
    registrarMetricaSemantica("consulta:ausencia");
    expect(obterTaxaDeAcertoSemantico()).toBe(0.5);
  });

  it("miss rate", async () => {
    registrarMetricaSemantica("consulta:acerto");
    registrarMetricaSemantica("consulta:ausencia");
    expect(obterTaxaDeErroSemantico()).toBe(0.5);
  });

  it("limparMetricasSemanticas resets", async () => {
    registrarMetricaSemantica("consulta:acerto");
    limparMetricasSemanticas();
    expect(obterTaxaDeAcertoSemantico()).toBe(0);
  });
});

describe("Integracao semantica com convertNFCeItems", () => {
  beforeEach(() => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", false);
    limparDicionario();
  });

  it("comporta-se igual sem a bandeira", async () => {
    const items: ProdutoDaNfce[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await converterItensDaNfce(items);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Arroz Branco 5 kg");
    expect(result[0].semantic).toBeUndefined();
  });

  it("acrescenta dados semanticos com a bandeira ligada", async () => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", true);
    const items: ProdutoDaNfce[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await converterItensDaNfce(items);
    expect(result).toHaveLength(1);
    expect(result[0].semantic).toBeDefined();
    expect(result[0].semantic?.source).toBe("heuristic");
  });

  it("usa o acerto do dicionario quando disponivel", async () => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", true);
    registrarAPartirDoBruto("ARROZ BRANCO 5KG", "mercearia", "Mercearia", "manual", true);
    const items: ProdutoDaNfce[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await converterItensDaNfce(items);
    expect(result[0].categoryId).toBe("mercearia");
    expect(result[0].semantic).toBeDefined();
    expect(result[0].semantic?.source).toBe("heuristic");
  });

  it("fallback to categorizer on miss", async () => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", true);
    const items: ProdutoDaNfce[] = [
      { name: "LEITE INTEGRAL 1L", qty: 1, price: 4.8 },
    ];
    const result = await converterItensDaNfce(items);
    expect(result).toHaveLength(1);
    expect(result[0].categoryId).toBeTruthy();
    expect(result[0].semantic).toBeDefined();
  });

  it("nunca bloqueia a importacao em caso de falha semantica", async () => {
    definirBandeira("HABILITAR_PIPELINE_SEMANTICO", true);
    const items: ProdutoDaNfce[] = [
      { name: "A", qty: 1, price: 1.0 },
    ];
    const result = await converterItensDaNfce(items);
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

describe("integração da busca semântica", () => {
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

  it("a busca ignora maiúsculas e minúsculas", async () => {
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
