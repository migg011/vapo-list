import { vi, describe, it, expect, beforeEach } from "vitest";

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
  gerarFingerprint,
  converterFingerprintParaTexto,
  gerarFingerprintComoTexto,
} from "../fingerprint";
import { normalizarNomeDeProduto } from "../normalizador";
import {
  buscarSemantica,
  registrarAPartirDoBruto,
  limparDicionario,
  obterTamanhoDaCamada1,
} from "../dicionario";

describe("Semantic Fingerprint Engine", () => {
  describe("gerarFingerprint", () => {
    it("interpreta marca + produto + variante + volume", () => {
      const fp = gerarFingerprint("LEITE ITALAC INTEGRAL 1L");
      expect(fp.marca).toBe("italac");
      expect(fp.produto).toBe("leite");
      expect(fp.variante).toBe("integral");
      expect(fp.volume).toBe("1l");
    });

    it("normaliza apelidos de variante: int -> integral", () => {
      const fp = gerarFingerprint("LEITE ITALAC INT 1L");
      expect(fp.variante).toBe("integral");
    });

    it("normaliza apelidos de variante: desn -> desnatado", () => {
      const fp = gerarFingerprint("LEITE ITALAC DESN 1L");
      expect(fp.variante).toBe("desnatado");
    });

    it("normaliza apelidos de variante: trad -> tradicional", () => {
      const fp = gerarFingerprint("LEITE ITALAC TRAD 1L");
      expect(fp.variante).toBe("tradicional");
    });

    it("preserva o volume como esta", () => {
      const fp = gerarFingerprint("ARROZ TIPO 1 5KG");
      expect(fp.volume).toBe("5kg");
    });

    it("trata volume de 500ml", () => {
      const fp = gerarFingerprint("REFRIGERANTE COCA-COLA 500ML");
      expect(fp.volume).toBe("500ml");
    });

    it("removes noise tokens: TP, CX, UN", () => {
      const fp = gerarFingerprint("LEITE INTEGRAL TP 1L CX");
      expect(fp.produto).toBe("leite");
      expect(fp.variante).toBe("integral");
    });

    it("remove o EAN do inicio", () => {
      const fp = gerarFingerprint("7891025301511 CREME DE LEITE");
      expect(fp.marca).toBe("");
      expect(fp.produto).toContain("creme");
    });

    it("trata marca com espaco: tio joão", () => {
      const fp = gerarFingerprint("ARROZ TIO JOÃO 5KG");
      expect(fp.marca).toBe("tiojao");
      expect(fp.produto).toBe("arroz");
      expect(fp.volume).toBe("5kg");
    });

    it("trata marca: 3 corações", () => {
      const fp = gerarFingerprint("CAFÉ 3 CORAÇÕES 500G");
      expect(fp.marca).toBe("3coracoes");
      expect(fp.produto).toBe("cafe");
    });

    it("preserva sem lactose como variante", () => {
      const fp = gerarFingerprint("LEITE INTEGRAL SEM LACTOSE 1L");
      expect(fp.variante).toBe("semlactose");
    });

    it("preserva zero acucar como variante", () => {
      const fp = gerarFingerprint("REFRIGERANTE ZERO AÇÚCAR 2L");
      expect(fp.variante).toBe("zeroacucar");
    });

    it("entrada vazia devolve fingerprint vazio", () => {
      const fp = gerarFingerprint("");
      expect(fp.marca).toBe("");
      expect(fp.produto).toBe("");
      expect(fp.variante).toBe("");
      expect(fp.volume).toBe("");
    });

    it("entrada nula devolve fingerprint vazio", () => {
      const fp = gerarFingerprint(null as unknown as string);
      expect(fp.marca).toBe("");
    });
  });

  describe("converterFingerprintParaTexto", () => {
    it("produz v1__marca__produto__variante__volume", () => {
      const fp = gerarFingerprint("LEITE ITALAC INTEGRAL 1L");
      const str = converterFingerprintParaTexto(fp);
      expect(str).toBe("v1__italac__leite__integral__1l");
    });

    it("preenche os segmentos vazios com o marcador", () => {
      const fp = gerarFingerprint("ARROZ");
      const str = converterFingerprintParaTexto(fp);
      expect(str).toBe("v1__x__arroz__x__x");
    });

    it("trata apenas marca", () => {
      const fp = gerarFingerprint("ITALAC");
      const str = converterFingerprintParaTexto(fp);
      expect(str).toBe("v1__italac__x__x__x");
    });
  });

  describe("fingerprintString", () => {
    it("e deterministico para a mesma entrada", () => {
      const a = gerarFingerprintComoTexto("LEITE ITALAC INTEGRAL 1L");
      const b = gerarFingerprintComoTexto("leite italac integral 1l");
      expect(a).toBe(b);
    });

    it("e deterministico para caixa diferente", () => {
      const a = gerarFingerprintComoTexto("Arroz Branco 5kg");
      const b = gerarFingerprintComoTexto("ARROZ BRANCO 5KG");
      const c = gerarFingerprintComoTexto("arroz branco 5kg");
      expect(a).toBe(b);
      expect(b).toBe(c);
    });

    it("e deterministico para espacos extras", () => {
      const a = gerarFingerprintComoTexto("LEITE  INTEGRAL  1L");
      const b = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("converges alias: int → integral", () => {
      const a = gerarFingerprintComoTexto("LEITE ITALAC INT 1L");
      const b = gerarFingerprintComoTexto("LEITE ITALAC INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("converges alias: desn → desnatado", () => {
      const a = gerarFingerprintComoTexto("LEITE ITALAC DESN 1L");
      const b = gerarFingerprintComoTexto("LEITE ITALAC DESNATADO 1L");
      expect(a).toBe(b);
    });

    it("converges alias: trad → tradicional", () => {
      const a = gerarFingerprintComoTexto("LEITE ITALAC TRAD 1L");
      const b = gerarFingerprintComoTexto("LEITE ITALAC TRADICIONAL 1L");
      expect(a).toBe(b);
    });

    it("integral ≠ desnatado (no collision)", () => {
      const a = gerarFingerprintComoTexto("LEITE ITALAC INTEGRAL 1L");
      const b = gerarFingerprintComoTexto("LEITE ITALAC DESNATADO 1L");
      expect(a).not.toBe(b);
    });

    it("TP nao altera a identidade", () => {
      const a = gerarFingerprintComoTexto("LEITE INTEGRAL TP 1L");
      const b = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("CX nao altera a identidade", () => {
      const a = gerarFingerprintComoTexto("LEITE INTEGRAL CX 1L");
      const b = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("UN nao altera a identidade", () => {
      const a = gerarFingerprintComoTexto("LEITE INTEGRAL UN 1L");
      const b = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("EAN nao altera a identidade", () => {
      const a = gerarFingerprintComoTexto("7891025301511 LEITE INTEGRAL 1L");
      const b = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("volume change alters identity", () => {
      const a = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      const b = gerarFingerprintComoTexto("LEITE INTEGRAL 2L");
      expect(a).not.toBe(b);
    });

    it("mudanca de marca altera a identidade", () => {
      const a = gerarFingerprintComoTexto("LEITE ITALAC INTEGRAL 1L");
      const b = gerarFingerprintComoTexto("LEITE PIRACANJUBA INTEGRAL 1L");
      expect(a).not.toBe(b);
    });

    it("mudanca de produto altera a identidade", () => {
      const a = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
      const b = gerarFingerprintComoTexto("CREME DE LEITE 1L");
      expect(a).not.toBe(b);
    });
  });
});

describe("normalizarNomeDeProduto", () => {
  it("extrai marca, produto, variante, volume", async () => {
    const n = await normalizarNomeDeProduto("LEITE ITALAC INTEGRAL 1L");
    expect(n.marca).toBe("italac");
    expect(n.produto).toBe("leite");
    expect(n.variante).toBe("integral");
    expect(n.volume).toBe("1l");
  });

  it("resolve apelidos de variante", async () => {
    const n = await normalizarNomeDeProduto("LEITE ITALAC INT 1L");
    expect(n.variante).toBe("integral");
  });

  it("removes noise tokens", async () => {
    const n = await normalizarNomeDeProduto("LEITE INTEGRAL TP CX UN 1L");
    expect(n.produto).toBe("leite");
    expect(n.variante).toBe("integral");
  });

  it("handles marca: tio joão", async () => {
    const n = await normalizarNomeDeProduto("ARROZ TIO JOÃO 5KG");
    expect(n.marca).toBe("tiojao");
    expect(n.produto).toBe("arroz");
    expect(n.volume).toBe("5kg");
  });

  it("trata marca: 3 corações", async () => {
    const n = await normalizarNomeDeProduto("CAFÉ 3 CORAÇÕES 500G");
    expect(n.marca).toBe("3coracoes");
    expect(n.produto).toBe("cafe");
  });

  it("preserva a variante sem lactose", async () => {
    const n = await normalizarNomeDeProduto("LEITE INTEGRAL SEM LACTOSE 1L");
    expect(n.variante).toBe("semlactose");
  });

  it("produz o nome canonico", async () => {
    const n = await normalizarNomeDeProduto("LEITE ITALAC INTEGRAL 1L");
    expect(n.nomeCanonico).toBe("italac leite integral 1l");
  });

  it("generates fingerprint string", async () => {
    const n = await normalizarNomeDeProduto("LEITE ITALAC INTEGRAL 1L");
    expect(n.fingerprint).toBe("v1__italac__leite__integral__1l");
  });

  it("entrada vazia", async () => {
    const n = await normalizarNomeDeProduto("");
    expect(n.nomeCanonico).toBe("");
    expect(n.fingerprint).toBe("");
  });
});

describe("Semantic Dictionary", () => {
  beforeEach(() => {
    limparDicionario();
  });

  it("registrarAPartirDoBruto creates entry", () => {
    const entry = registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(entry.canonicalFingerprint).toBe("v1__italac__leite__integral__1l");
    expect(entry.categoryId).toBe("laticinios");
    expect(entry.source).toBe("heuristic");
    expect(obterTamanhoDaCamada1()).toBe(1);
  });

  it("buscarSemantica acerta em entrada registrada", async () => {
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    const result = await buscarSemantica("leite italac integral 1l");
    expect(result.acerto).toBe(true);
    expect(result.entrada?.categoryId).toBe("laticinios");
  });

  it("buscarSemantica nao encontra produto desconhecido", async () => {
    const result = await buscarSemantica("PRODUTO DESCONHECIDO");
    expect(result.acerto).toBe(false);
  });

  it("buscarSemantica ignora maiúsculas e minúsculas", async () => {
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    const a = await buscarSemantica("LEITE ITALAC INTEGRAL 1L");
    const b = await buscarSemantica("leite italac integral 1l");
    expect(a.acerto).toBe(true);
    expect(b.acerto).toBe(true);
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("buscarSemantica normalizes aliases", async () => {
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    const result = await buscarSemantica("LEITE ITALAC INT 1L");
    expect(result.acerto).toBe(true);
    expect(result.entrada?.categoryId).toBe("laticinios");
  });

  it("registrarAPartirDoBruto é idempotente", () => {
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(obterTamanhoDaCamada1()).toBe(1);
  });

  it("limparDicionario esvazia o dicionario", () => {
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    limparDicionario();
    expect(obterTamanhoDaCamada1()).toBe(0);
  });
});
