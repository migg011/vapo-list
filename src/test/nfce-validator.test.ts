import { describe, it, expect } from "vitest";
import { validateNFCeQRCode } from "../services/nfce/validateNFCe";

const ACCESS_KEY = "12345678901234567890123456789012345678901234";
const CHAVE_44 = "35200627089397000106550010000012341876543210";

describe("validateNFCeQRCode", () => {
  it("rejects empty input", () => {
    const r = validateNFCeQRCode("");
    expect(r.valid).toBe(false);
  });

  it("rejects short input", () => {
    const r = validateNFCeQRCode("abc");
    expect(r.valid).toBe(false);
  });

  it("rejects invalid URL", () => {
    const r = validateNFCeQRCode("this is not a url at all and is quite long");
    expect(r.valid).toBe(false);
    expect(r.error).toContain("URL válida");
  });

  it("rejects non-http protocol", () => {
    const r = validateNFCeQRCode("ftp://sefaz.sp.gov.br/x");
    expect(r.valid).toBe(false);
    expect(r.error).toContain("HTTP/HTTPS");
  });

  it("rejects non-SEFAZ host", () => {
    const r = validateNFCeQRCode("https://google.com");
    expect(r.valid).toBe(false);
    expect(r.error).toContain("NFC-e");
  });

  it("rejects SEFAZ URL without NFCe path", () => {
    const r = validateNFCeQRCode("https://sefaz.sp.gov.br/outro");
    expect(r.valid).toBe(false);
  });

  it("rejects SEFAZ NFCe URL without p param", () => {
    const r = validateNFCeQRCode("https://sefaz.sp.gov.br/NFCE/NFCe.shtml");
    expect(r.valid).toBe(false);
    expect(r.error).toContain("parâmetro de acesso");
  });

  it("rejects SEFAZ NFCe URL with invalid access key", () => {
    const r = validateNFCeQRCode("https://sefaz.sp.gov.br/NFCE/NFCe.shtml?p=abc");
    expect(r.valid).toBe(false);
    expect(r.error).toContain("Chave de acesso");
  });

  it("accepts valid SP NFC-e URL with www", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("SP");
      expect(r.data.stateName).toBe("São Paulo");
      expect(r.data.accessKey).toBe(CHAVE_44);
    }
  });

  it("accepts valid MG NFC-e URL without www", () => {
    const url = `https://sefaz.mg.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("MG");
      expect(r.data.stateName).toBe("Minas Gerais");
    }
  });

  it("accepts valid RS NFC-e URL", () => {
    const url = `https://www.sefaz.rs.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("RS");
      expect(r.data.accessKey).toBe(CHAVE_44);
    }
  });

  it("accepts URL with access key only (no pipe)", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.accessKey).toBe(CHAVE_44);
    }
  });

  it("extracts first 44-digit segment from pipe-delimited p param", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.accessKey).toBe(CHAVE_44);
    }
  });

  it("accepts non-www subdomain like www4.sefaz.rs.gov.br", () => {
    const url = `https://www4.sefaz.rs.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("RS");
    }
  });

  it("accepts subdomain like nfce.sefaz.pe.gov.br", () => {
    const url = `https://nfce.sefaz.pe.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("PE");
    }
  });

  it("handles unknown UF gracefully", () => {
    const url = `https://sefaz.xx.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("XX");
      expect(r.data.stateName).toBe("XX");
    }
  });

  it("stores the raw URL in NFCeData", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.raw).toBe(url);
      expect(r.data.url).toBe(url);
    }
  });
});
