import { vi, describe, it, expect } from "vitest";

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

import { validarQrCodeDaNfce } from "@/servicos/nfce/validarNfce";
import { normalizarUrlDaNfce } from "@/servicos/nfce/utilitarios";
import { analisarItensDaNfce } from "@/servicos/nfce/analisarHtmlDaNfce";
import { converterItensDaNfce } from "@/servicos/nfce/converterItensDaNfce";
import type { ProdutoDaNfce, ResultadoDaAnalise } from "@/servicos/nfce/tipos";

const CHAVE_44 = "35200627089397000106550010000012341876543210";
const AM_CHAVE = "13240112345678000100650010000001234000000019";

function makeProduct(overrides: Partial<ProdutoDaNfce> = {}): ProdutoDaNfce {
  return { name: "ARROZ BRANCO 5KG", qty: 1, price: 25.9, ...overrides };
}

function getItems(result: ResultadoDaAnalise) {
  return result.items;
}

function tableHtml(linhasTabela: string): string {
  return `<!DOCTYPE html><html><body>
    <table class="tabResult" id="tabResult">
      <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Vl Unit</th><th>Vl Total</th></tr></thead>
      <tbody>${linhasTabela}</tbody>
    </table>
  </body></html>`;
}

function row(cells: string[]): string {
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

describe("DESTRUCTIVE: Validator — Bypass attacks", () => {
  it("REJEITA subdomínios maliciosos (crítico de segurança)", async () => {
    expect(validarQrCodeDaNfce(`https://evil.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://attacker.sefaz.am.gov.br/NFCE?p=${AM_CHAVE}`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://fake.sefaz.mg.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("REJEITA variantes de falsificação de domínio", async () => {
    expect(validarQrCodeDaNfce(`https://sefaz-sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://sefaz_sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://sefazsp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://sefaz.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("auto-upgrades HTTP protocol (legacy QR codes)", async () => {
    expect(validarQrCodeDaNfce(`http://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(true);
  });

  it("REJEITA protocolos exóticos", async () => {
    expect(validarQrCodeDaNfce("ftp://sefaz.sp.gov.br/NFCE").valid).toBe(false);
    expect(validarQrCodeDaNfce("javascript:alert(1)").valid).toBe(false);
    expect(validarQrCodeDaNfce("data:text/html,<h1>evil</h1>").valid).toBe(false);
    expect(validarQrCodeDaNfce("file:///etc/passwd").valid).toBe(false);
  });

  it("REJEITA localhost e IPs privados", async () => {
    expect(validarQrCodeDaNfce("https://localhost/steal").valid).toBe(false);
    expect(validarQrCodeDaNfce("https://127.0.0.1/steal").valid).toBe(false);
    expect(validarQrCodeDaNfce("https://192.168.1.1/steal").valid).toBe(false);
    expect(validarQrCodeDaNfce("https://10.0.0.1/steal").valid).toBe(false);
  });

  it("REJEITA encurtadores de URL", async () => {
    expect(validarQrCodeDaNfce("https://bit.ly/abc123").valid).toBe(false);
    expect(validarQrCodeDaNfce("https://tinyurl.com/xyz").valid).toBe(false);
  });

  it("REJEITA chaves de acesso malformadas", async () => {
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=abc`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=1234567890123456789012345678901234567890123`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=123456789012345678901234567890123456789012345`).valid).toBe(false);
  });

  it("REJEITA bytes nulos e caracteres de controle", async () => {
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x00`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x01\x02\x03`).valid).toBe(false);
  });

  it("REJEITA divergência de estado do IBGE", async () => {
    expect(validarQrCodeDaNfce(`https://sefaz.mg.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("ACEITA todos os subdomínios válidos", async () => {
    const subs = ["www", "www4", "nfce", "sistemas"];
    for (const sub of subs) {
      const r = validarQrCodeDaNfce(`https://${sub}.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`);
      expect(r.valid).toBe(true);
    }
    const bare = validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`);
    expect(bare.valid).toBe(true);
  });
});

describe("DESTRUCTIVE: HTTP→HTTPS Normalization — Security", () => {
  it("normaliza o HTTP legado da SEFAZ-AM para HTTPS", async () => {
    const legacy = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizarUrlDaNfce(legacy);
    expect(normalized).toBe(`https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`);
  });

  it("normaliza HTTP sem distinção de caixa", async () => {
    expect(normalizarUrlDaNfce("HTTP://sistemas.sefaz.am.gov.br/NFCe")).toBe("https://sistemas.sefaz.am.gov.br/NFCe");
    expect(normalizarUrlDaNfce("Http://sistemas.sefaz.am.gov.br/NFCe")).toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("NÃO normaliza ftp, javascript, data, file", async () => {
    expect(normalizarUrlDaNfce("ftp://evil.com")).toBe("ftp://evil.com");
    expect(normalizarUrlDaNfce("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(normalizarUrlDaNfce("data:text/html,<h1>x</h1>")).toBe("data:text/html,<h1>x</h1>");
    expect(normalizarUrlDaNfce("file:///etc/passwd")).toBe("file:///etc/passwd");
  });

  it("NÃO normaliza http:// no meio da string", async () => {
    expect(normalizarUrlDaNfce("prefix http://sp.gov.br")).toBe("prefix http://sp.gov.br");
  });

  it("host HTTP malicioso continua rejeitado após a normalização", async () => {
    const evil = normalizarUrlDaNfce(`http://evil.sefaz.am.gov.br/nfce?p=${AM_CHAVE}`);
    expect(evil).toMatch(/^https:\/\//);
    expect(validarQrCodeDaNfce(evil).valid).toBe(false);
  });

  it("http://localhost rejeitado após a normalização", async () => {
    expect(validarQrCodeDaNfce(normalizarUrlDaNfce("http://localhost/steal")).valid).toBe(false);
  });

  it("http://192.168.1.1 rejeitado após a normalização", async () => {
    expect(validarQrCodeDaNfce(normalizarUrlDaNfce("http://192.168.1.1/steal")).valid).toBe(false);
  });

  it("HTTP legado da SEFAZ-AM aceito pelo fluxo normalize→validate", async () => {
    const legacy = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const r = validarQrCodeDaNfce(normalizarUrlDaNfce(legacy));
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("AM");
  });

  it("HTTP legado da SEFAZ-SP aceito pelo fluxo normalize→validate", async () => {
    const legacy = `http://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`;
    const r = validarQrCodeDaNfce(normalizarUrlDaNfce(legacy));
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("SP");
  });

  it("already-HTTPS URL passes through unchanged", async () => {
    const secure = `https://sistemas.sefaz.am.gov.br/nfce?p=${AM_CHAVE}`;
    expect(normalizarUrlDaNfce(secure)).toBe(secure);
  });
});

describe("DESTRUTIVO: analisador — casos de borda", () => {
  it("devolve [] para HTML vazio/nulo", async () => {
    expect(getItems(analisarItensDaNfce(""))).toEqual([]);
    expect(getItems(analisarItensDaNfce("<html></html>"))).toEqual([]);
  });

  it("trata nomes de produto extremamente longos", async () => {
    const longName = "A".repeat(500);
    const html = tableHtml(row(["1", longName, "1", "UN", "10,00", "10,00"]));
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    if (items.length > 0) {
      expect(items[0].name).toBe(longName);
    }
  });

  it("trata preços com 3+ casas decimais", async () => {
    const html = tableHtml(row(["1", "PRODUTO", "1", "UN", "25,999", "25,999"]));
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    if (items.length > 0) {
      expect(items[0].price).toBe(26);
    }
  });

  it("trata qty decimal em itens de kg (inversão aprovada: P2 do §11 — a fração segue em vez de arredondar para o inteiro)", async () => {
    const html = tableHtml(row(["1", "PRODUTO KG", "1,5", "KG", "10,00", "15,00"]));
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].qty).toBe(1.5);
  });

  it("trata linhas com apenas 2 células (ignoradas)", async () => {
    const html = tableHtml(
      row(["1", "ARROZ", "2", "UN", "10,00", "20,00"]) +
      row(["X", "Y"]) +
      row(["2", "FEIJÃO", "3", "UN", "8,50", "25,50"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBe(2);
  });

  it("trata 100 produtos idênticos (dedup)", async () => {
    const linhasTabela = Array.from({ length: 100 }, () =>
      row(["1", "ARROZ", "1", "UN", "10,00", "10,00"])
    ).join("");
    const html = tableHtml(linhasTabela);
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
  });

  it("trata formatos de preço misturados", async () => {
    const html = tableHtml(
      row(["1", "PRODUTO A", "1", "UN", "10,50", "10,50"]) +
      row(["2", "PRODUTO B", "2", "UN", "1.250,90", "2.501,80"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[1].price).toBe(1250.9);
  });
});

describe("DESTRUCTIVE: Converter — Financial boundary attacks", () => {
  it("REJEITA price=Infinity", async () => {
    expect(await converterItensDaNfce([makeProduct({ price: Infinity })])).toHaveLength(0);
  });

  it("REJEITA price=-Infinity", async () => {
    expect(await converterItensDaNfce([makeProduct({ price: -Infinity })])).toHaveLength(0);
  });

  it("REJEITA price=NaN", async () => {
    expect(await converterItensDaNfce([makeProduct({ price: NaN })])).toHaveLength(0);
  });

  it("ALLOWS negative price (discount/tax line)", async () => {
    const items = await converterItensDaNfce([makeProduct({ price: -10 })]);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(-10);
  });

  it("REJEITA price > PRECO_MAXIMO", async () => {
    expect(await converterItensDaNfce([makeProduct({ price: 10000 })])).toHaveLength(0);
  });

  it("REJEITA qty=Infinity (limitado a 1)", async () => {
    const items = await converterItensDaNfce([makeProduct({ qty: Infinity })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("REJEITA qty=NaN (limitado a 1)", async () => {
    const items = await converterItensDaNfce([makeProduct({ qty: NaN })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("limita qty=0 para 1", async () => {
    const items = await converterItensDaNfce([makeProduct({ qty: 0 })]);
    expect(items[0].qty).toBe(1);
  });

  it("limita qty=-5 para 1", async () => {
    const items = await converterItensDaNfce([makeProduct({ qty: -5 })]);
    expect(items[0].qty).toBe(1);
  });

  it("REJEITA qty > QUANTIDADE_MAXIMA (999)", async () => {
    expect(await converterItensDaNfce([makeProduct({ qty: 1000 })])).toHaveLength(0);
  });

  it("REJEITA nome com menos de 2 caracteres", async () => {
    expect(await converterItensDaNfce([makeProduct({ name: "A" })])).toHaveLength(0);
    expect(await converterItensDaNfce([makeProduct({ name: "" })])).toHaveLength(0);
    expect(await converterItensDaNfce([makeProduct({ name: "   " })])).toHaveLength(0);
  });

  it("trata XSS no nome (o analisador remove tags HTML antes do conversor)", async () => {
    const items = await converterItensDaNfce([makeProduct({ name: "<script>alert(1)</script>" })]);
    if (items.length > 0) {
      expect(items[0].name).not.toContain("<script>");
    }
  });

  it("trata injeção de SQL no nome", async () => {
    const items = await converterItensDaNfce([makeProduct({ name: "'; DROP TABLE items; --" })]);
    if (items.length > 0) {
      expect(items[0].name).not.toContain("DROP");
    }
  });
});

describe("DESTRUCTIVE: Full pipeline — parse → convert", () => {
  it("produz ItemsParseados válidos a partir do HTML da tabela", async () => {
    const html = tableHtml(
      row(["1", "ARROZ BRANCO 5KG", "2", "UN", "25,90", "51,80"]) +
      row(["2", "FEIJÃO PRETO 1KG", "3", "UN", "8,50", "25,50"])
    );
    const parsed = getItems(analisarItensDaNfce(html));
    const converted = await converterItensDaNfce(parsed);
    expect(converted).toHaveLength(2);
    expect(converted[0].name).toBe("Arroz Branco 5 kg");
    expect(converted[0].qty).toBe(2);
    expect(converted[0].price).toBe(25.9);
    expect(typeof converted[0].categoryId).toBe("string");
  });

  it("descarta itens inválidos no pipeline", async () => {
    const html = tableHtml(
      row(["1", "ARROZ", "2", "UN", "25,90", "51,80"]) +
      row(["2", "PRODUTO OVERPRICED", "1", "UN", "99999,00", "99999,00"])
    );
    const parsed = getItems(analisarItensDaNfce(html));
    const converted = await converterItensDaNfce(parsed);
    expect(converted.length).toBeLessThanOrEqual(1);
  });

  it("entrada vazia → saída vazia", async () => {
    const converted = await converterItensDaNfce([]);
    expect(converted).toEqual([]);
  });
});
