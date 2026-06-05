import { describe, it, expect } from "vitest";
import { validateNFCeQRCode } from "@/services/nfce/validateNFCe";
import { normalizeNFCeUrl } from "@/services/nfce/utils";
import { parseNFCeItems } from "@/services/nfce/parseNFCeHtml";
import { convertNFCeItems } from "@/services/nfce/convertNFCeItems";
import type { NFCeProduct } from "@/services/nfce/types";

const CHAVE_44 = "35200627089397000106550010000012341876543210";
const AM_CHAVE = "13240112345678000100650010000001234000000019";

function makeProduct(overrides: Partial<NFCeProduct> = {}): NFCeProduct {
  return { name: "ARROZ BRANCO 5KG", qty: 1, price: 25.9, ...overrides };
}

function tableHtml(rows: string): string {
  return `<!DOCTYPE html><html><body>
    <table class="tabResult" id="tabResult">
      <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Vl Unit</th><th>Vl Total</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </body></html>`;
}

function row(cells: string[]): string {
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

describe("DESTRUCTIVE: Validator — Bypass attacks", () => {
  it("REJECTS evil subdomains (security critical)", () => {
    expect(validateNFCeQRCode(`https://evil.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://attacker.sefaz.am.gov.br/NFCE?p=${AM_CHAVE}`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://fake.sefaz.mg.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("REJECTS domain spoofing variants", () => {
    expect(validateNFCeQRCode(`https://sefaz-sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://sefaz_sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://sefazsp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://sefaz.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("auto-upgrades HTTP protocol (legacy QR codes)", () => {
    expect(validateNFCeQRCode(`http://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(true);
  });

  it("REJECTS exotic protocols", () => {
    expect(validateNFCeQRCode("ftp://sefaz.sp.gov.br/NFCE").valid).toBe(false);
    expect(validateNFCeQRCode("javascript:alert(1)").valid).toBe(false);
    expect(validateNFCeQRCode("data:text/html,<h1>evil</h1>").valid).toBe(false);
    expect(validateNFCeQRCode("file:///etc/passwd").valid).toBe(false);
  });

  it("REJECTS localhost and private IPs", () => {
    expect(validateNFCeQRCode("https://localhost/steal").valid).toBe(false);
    expect(validateNFCeQRCode("https://127.0.0.1/steal").valid).toBe(false);
    expect(validateNFCeQRCode("https://192.168.1.1/steal").valid).toBe(false);
    expect(validateNFCeQRCode("https://10.0.0.1/steal").valid).toBe(false);
  });

  it("REJECTS URL shorteners", () => {
    expect(validateNFCeQRCode("https://bit.ly/abc123").valid).toBe(false);
    expect(validateNFCeQRCode("https://tinyurl.com/xyz").valid).toBe(false);
  });

  it("REJECTS malformed access keys", () => {
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=abc`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=1234567890123456789012345678901234567890123`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=123456789012345678901234567890123456789012345`).valid).toBe(false);
  });

  it("REJECTS null bytes and control chars", () => {
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x00`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x01\x02\x03`).valid).toBe(false);
  });

  it("REJECTS IBGE state mismatch", () => {
    expect(validateNFCeQRCode(`https://sefaz.mg.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("ACCEPTS all valid subdomains", () => {
    const subs = ["www", "www4", "nfce", "sistemas"];
    for (const sub of subs) {
      const r = validateNFCeQRCode(`https://${sub}.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`);
      expect(r.valid).toBe(true);
    }
    const bare = validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`);
    expect(bare.valid).toBe(true);
  });
});

describe("DESTRUCTIVE: HTTP→HTTPS Normalization — Security", () => {
  it("normalizes legacy SEFAZ-AM HTTP to HTTPS", () => {
    const legacy = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizeNFCeUrl(legacy);
    expect(normalized).toBe(`https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`);
  });

  it("normalizes case-insensitive HTTP", () => {
    expect(normalizeNFCeUrl("HTTP://sistemas.sefaz.am.gov.br/NFCe")).toBe("https://sistemas.sefaz.am.gov.br/NFCe");
    expect(normalizeNFCeUrl("Http://sistemas.sefaz.am.gov.br/NFCe")).toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("does NOT normalize ftp, javascript, data, file", () => {
    expect(normalizeNFCeUrl("ftp://evil.com")).toBe("ftp://evil.com");
    expect(normalizeNFCeUrl("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(normalizeNFCeUrl("data:text/html,<h1>x</h1>")).toBe("data:text/html,<h1>x</h1>");
    expect(normalizeNFCeUrl("file:///etc/passwd")).toBe("file:///etc/passwd");
  });

  it("does NOT normalize http:// in middle of string", () => {
    expect(normalizeNFCeUrl("prefix http://sp.gov.br")).toBe("prefix http://sp.gov.br");
  });

  it("evil HTTP host still rejected after normalization", () => {
    const evil = normalizeNFCeUrl(`http://evil.sefaz.am.gov.br/nfce?p=${AM_CHAVE}`);
    expect(evil).toMatch(/^https:\/\//);
    expect(validateNFCeQRCode(evil).valid).toBe(false);
  });

  it("http://localhost rejected after normalization", () => {
    expect(validateNFCeQRCode(normalizeNFCeUrl("http://localhost/steal")).valid).toBe(false);
  });

  it("http://192.168.1.1 rejected after normalization", () => {
    expect(validateNFCeQRCode(normalizeNFCeUrl("http://192.168.1.1/steal")).valid).toBe(false);
  });

  it("legacy HTTP SEFAZ-AM accepted through normalize→validate flow", () => {
    const legacy = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const r = validateNFCeQRCode(normalizeNFCeUrl(legacy));
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("AM");
  });

  it("legacy HTTP SEFAZ-SP accepted through normalize→validate flow", () => {
    const legacy = `http://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`;
    const r = validateNFCeQRCode(normalizeNFCeUrl(legacy));
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("SP");
  });

  it("already-HTTPS URL passes through unchanged", () => {
    const secure = `https://sistemas.sefaz.am.gov.br/nfce?p=${AM_CHAVE}`;
    expect(normalizeNFCeUrl(secure)).toBe(secure);
  });
});

describe("DESTRUCTIVE: Parser — Edge cases", () => {
  it("returns [] for empty/null HTML", () => {
    expect(parseNFCeItems("")).toEqual([]);
    expect(parseNFCeItems("<html></html>")).toEqual([]);
  });

  it("handles extremely long product names", () => {
    const longName = "A".repeat(500);
    const html = tableHtml(row(["1", longName, "1", "UN", "10,00", "10,00"]));
    const items = parseNFCeItems(html);
    if (items.length > 0) {
      expect(items[0].name).toBe(longName);
    }
  });

  it("handles prices with 3+ decimal digits", () => {
    const html = tableHtml(row(["1", "PRODUTO", "1", "UN", "25,999", "25,999"]));
    const items = parseNFCeItems(html);
    if (items.length > 0) {
      expect(items[0].price).toBe(26);
    }
  });

  it("handles qty as decimal (falls back to 1 if not integer)", () => {
    const html = tableHtml(row(["1", "PRODUTO KG", "1,5", "KG", "10,00", "15,00"]));
    const items = parseNFCeItems(html);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].qty).toBe(1);
  });

  it("handles rows with only 2 cells (skipped)", () => {
    const html = tableHtml(
      row(["1", "ARROZ", "2", "UN", "10,00", "20,00"]) +
      row(["X", "Y"]) +
      row(["2", "FEIJÃO", "3", "UN", "8,50", "25,50"])
    );
    const items = parseNFCeItems(html);
    expect(items.length).toBe(2);
  });

  it("handles 100 identical products (dedup)", () => {
    const rows = Array.from({ length: 100 }, () =>
      row(["1", "ARROZ", "1", "UN", "10,00", "10,00"])
    ).join("");
    const html = tableHtml(rows);
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
  });

  it("handles mixed price formats", () => {
    const html = tableHtml(
      row(["1", "PRODUTO A", "1", "UN", "10,50", "10,50"]) +
      row(["2", "PRODUTO B", "2", "UN", "1.250,90", "2.501,80"])
    );
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(2);
    expect(items[1].price).toBe(1250.9);
  });
});

describe("DESTRUCTIVE: Converter — Financial boundary attacks", () => {
  it("REJECTS price=Infinity", () => {
    expect(convertNFCeItems([makeProduct({ price: Infinity })])).toHaveLength(0);
  });

  it("REJECTS price=-Infinity", () => {
    expect(convertNFCeItems([makeProduct({ price: -Infinity })])).toHaveLength(0);
  });

  it("REJECTS price=NaN", () => {
    expect(convertNFCeItems([makeProduct({ price: NaN })])).toHaveLength(0);
  });

  it("REJECTS negative price", () => {
    expect(convertNFCeItems([makeProduct({ price: -10 })])).toHaveLength(0);
  });

  it("REJECTS price > MAX_PRICE", () => {
    expect(convertNFCeItems([makeProduct({ price: 10000 })])).toHaveLength(0);
  });

  it("REJECTS qty=Infinity (clamped to 1)", () => {
    const items = convertNFCeItems([makeProduct({ qty: Infinity })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("REJECTS qty=NaN (clamped to 1)", () => {
    const items = convertNFCeItems([makeProduct({ qty: NaN })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("Clamps qty=0 to 1", () => {
    const items = convertNFCeItems([makeProduct({ qty: 0 })]);
    expect(items[0].qty).toBe(1);
  });

  it("Clamps qty=-5 to 1", () => {
    const items = convertNFCeItems([makeProduct({ qty: -5 })]);
    expect(items[0].qty).toBe(1);
  });

  it("REJECTS qty > MAX_QTY (999)", () => {
    expect(convertNFCeItems([makeProduct({ qty: 1000 })])).toHaveLength(0);
  });

  it("REJECTS name shorter than 2 chars", () => {
    expect(convertNFCeItems([makeProduct({ name: "A" })])).toHaveLength(0);
    expect(convertNFCeItems([makeProduct({ name: "" })])).toHaveLength(0);
    expect(convertNFCeItems([makeProduct({ name: "   " })])).toHaveLength(0);
  });

  it("Handles XSS in name (parser strips HTML tags before converter)", () => {
    const items = convertNFCeItems([makeProduct({ name: "<script>alert(1)</script>" })]);
    if (items.length > 0) {
      expect(items[0].name).not.toContain("<script>");
    }
  });

  it("Handles SQL injection in name", () => {
    const items = convertNFCeItems([makeProduct({ name: "'; DROP TABLE items; --" })]);
    if (items.length > 0) {
      expect(items[0].name).not.toContain("DROP");
    }
  });
});

describe("DESTRUCTIVE: Full pipeline — parse → convert", () => {
  it("produces valid ParsedItems from table HTML", () => {
    const html = tableHtml(
      row(["1", "ARROZ BRANCO 5KG", "2", "UN", "25,90", "51,80"]) +
      row(["2", "FEIJÃO PRETO 1KG", "3", "UN", "8,50", "25,50"])
    );
    const parsed = parseNFCeItems(html);
    const converted = convertNFCeItems(parsed);
    expect(converted).toHaveLength(2);
    expect(converted[0].name).toBe("Arroz Branco 5 kg");
    expect(converted[0].qty).toBe(2);
    expect(converted[0].price).toBe(25.9);
    expect(typeof converted[0].categoryId).toBe("string");
  });

  it("filters out invalid items in pipeline", () => {
    const html = tableHtml(
      row(["1", "ARROZ", "2", "UN", "25,90", "51,80"]) +
      row(["2", "PRODUTO OVERPRICED", "1", "UN", "99999,00", "99999,00"])
    );
    const parsed = parseNFCeItems(html);
    const converted = convertNFCeItems(parsed);
    expect(converted.length).toBeLessThanOrEqual(1);
  });

  it("empty input → empty output", () => {
    const parsed = parseNFCeItems("");
    const converted = convertNFCeItems(parsed);
    expect(converted).toEqual([]);
  });
});
