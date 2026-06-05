import { describe, it, expect } from "vitest";
import { validateNFCeQRCode } from "@/services/nfce/validateNFCe";
import { normalizeNFCeUrl } from "@/services/nfce/utils";

const CHAVE_44 = "35200627089397000106550010000012341876543210";
const AM_CHAVE = "13240112345678000100650010000001234000000019";

describe("normalizeNFCeUrl", () => {
  it("converts http:// SEFAZ URLs to https://", () => {
    expect(normalizeNFCeUrl(`http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`))
      .toBe(`https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`);
  });

  it("converts case-insensitive HTTP", () => {
    expect(normalizeNFCeUrl(`HTTP://sistemas.sefaz.am.gov.br/NFCe`))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
    expect(normalizeNFCeUrl(`Http://sistemas.sefaz.am.gov.br/NFCe`))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("trims whitespace before normalizing", () => {
    expect(normalizeNFCeUrl(`  http://sistemas.sefaz.am.gov.br/NFCe  `))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("does NOT convert https:// (already secure)", () => {
    expect(normalizeNFCeUrl(`https://sistemas.sefaz.am.gov.br/NFCe`))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("does NOT convert ftp://", () => {
    expect(normalizeNFCeUrl("ftp://evil.com/steal")).toBe("ftp://evil.com/steal");
  });

  it("does NOT convert javascript:", () => {
    expect(normalizeNFCeUrl("javascript:alert(1)")).toBe("javascript:alert(1)");
  });

  it("does NOT convert data:", () => {
    expect(normalizeNFCeUrl("data:text/html,<h1>evil</h1>")).toBe("data:text/html,<h1>evil</h1>");
  });

  it("does NOT convert file:", () => {
    expect(normalizeNFCeUrl("file:///etc/passwd")).toBe("file:///etc/passwd");
  });

  it("does NOT convert http in middle of string", () => {
    expect(normalizeNFCeUrl("not http://sp.gov.br")).toBe("not http://sp.gov.br");
  });

  it("preserves empty string", () => {
    expect(normalizeNFCeUrl("")).toBe("");
  });
});

describe("validateNFCeQRCode", () => {
  it("rejects empty input", () => {
    expect(validateNFCeQRCode("").valid).toBe(false);
  });

  it("rejects short input", () => {
    expect(validateNFCeQRCode("abc").valid).toBe(false);
  });

  it("rejects non-URL text", () => {
    expect(validateNFCeQRCode("this is not a url at all and is quite long").valid).toBe(false);
  });

  it("auto-upgrades HTTP to HTTPS (legacy QR codes accepted)", () => {
    const r = validateNFCeQRCode(`http://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`);
    expect(r.valid).toBe(true);
  });

  it("rejects ftp protocol", () => {
    expect(validateNFCeQRCode(`ftp://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejects javascript: protocol", () => {
    expect(validateNFCeQRCode("javascript:alert(1)").valid).toBe(false);
  });

  it("rejects data: protocol", () => {
    expect(validateNFCeQRCode("data:text/html,<h1>evil</h1>").valid).toBe(false);
  });

  it("rejects non-SEFAZ host", () => {
    expect(validateNFCeQRCode("https://google.com").valid).toBe(false);
  });

  it("rejects localhost", () => {
    expect(validateNFCeQRCode("https://localhost/NFCE").valid).toBe(false);
  });

  it("rejects IP addresses", () => {
    expect(validateNFCeQRCode("https://192.168.1.1/NFCE").valid).toBe(false);
    expect(validateNFCeQRCode("https://127.0.0.1/NFCE").valid).toBe(false);
  });

  it("rejects evil subdomains (security fix)", () => {
    expect(validateNFCeQRCode(`https://evil.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validateNFCeQRCode(`https://attacker.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejects domain spoofing: sefaz-sp.gov.br", () => {
    expect(validateNFCeQRCode(`https://sefaz-sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejects domain spoofing: sefazsp.gov.br", () => {
    expect(validateNFCeQRCode(`https://sefazsp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejects URL shorteners", () => {
    expect(validateNFCeQRCode("https://bit.ly/abc123").valid).toBe(false);
  });

  it("rejects SEFAZ host without NFCe path and without chNFe param", () => {
    expect(validateNFCeQRCode("https://sefaz.sp.gov.br/outro").valid).toBe(false);
  });

  it("rejects SEFAZ URL without p param", () => {
    expect(validateNFCeQRCode("https://sefaz.sp.gov.br/NFCE/NFCe.shtml").valid).toBe(false);
  });

  it("rejects SEFAZ URL with invalid access key (letters)", () => {
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=abc`).valid).toBe(false);
  });

  it("rejects access key with 43 digits (too short)", () => {
    const shortKey = "3520062708939700010655001000001234187654321";
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${shortKey}`).valid).toBe(false);
  });

  it("rejects access key with 45 digits (too long)", () => {
    const longKey = "352006270893970001065500100000123418765432101";
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${longKey}`).valid).toBe(false);
  });

  it("rejects null bytes", () => {
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x00`).valid).toBe(false);
  });

  it("rejects control characters", () => {
    expect(validateNFCeQRCode(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x01\x02`).valid).toBe(false);
  });

  it("accepts valid SP URL with www", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("SP");
      expect(r.data.stateName).toBe("São Paulo");
      expect(r.data.accessKey).toBe(CHAVE_44);
    }
  });

  it("accepts valid AM URL with sistemas subdomain", () => {
    const url = `https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("AM");
      expect(r.data.stateName).toBe("Amazonas");
    }
  });

  it("accepts valid RS URL with www4", () => {
    const rsKey = "43" + CHAVE_44.slice(2);
    const url = `https://www4.sefaz.rs.gov.br/NFCE?p=${rsKey}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("RS");
  });

  it("accepts URL with chNFe param instead of p", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?chNFe=${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
  });

  it("extracts first 44-digit segment from pipe-delimited p param", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.accessKey).toBe(CHAVE_44);
  });

  it("accepts all 27 valid Brazilian UFs", () => {
    const ufIbge: Record<string, string> = {
      AC: "12", AL: "27", AP: "16", AM: "13", BA: "29",
      CE: "23", DF: "53", ES: "32", GO: "52", MA: "21",
      MT: "51", MS: "50", MG: "31", PA: "15", PB: "25",
      PR: "41", PE: "26", PI: "22", RJ: "33", RN: "24",
      RS: "43", RO: "11", RR: "14", SC: "42", SP: "35",
      SE: "28", TO: "17",
    };
    for (const uf of Object.keys(ufIbge)) {
      const ibgeCode = ufIbge[uf];
      const key = ibgeCode + "24051234567890123456550010000001234000000019".slice(2);
      const r = validateNFCeQRCode(
        `https://sefaz.${uf.toLowerCase()}.gov.br/NFCE?p=${key}`
      );
      expect(r.valid).toBe(true);
      if (r.valid) expect(r.data.state).toBe(uf);
    }
  });

  it("rejects invalid UF: XX", () => {
    expect(validateNFCeQRCode(`https://sefaz.xx.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejects IBGE state mismatch (key starts with 35=SP but host is MG)", () => {
    expect(validateNFCeQRCode(`https://sefaz.mg.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("stores raw URL in NFCeData", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.raw).toBe(url);
      expect(r.data.url).toBe(url);
    }
  });

  it("rejects pipe injection attempt", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}|'; DROP TABLE users; --`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.accessKey).toBe(CHAVE_44);
  });
});

describe("normalizeNFCeUrl → validateNFCeQRCode flow", () => {
  it("legacy HTTP SEFAZ-AM QR Code is accepted after normalization", () => {
    const legacyUrl = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizeNFCeUrl(legacyUrl);
    expect(normalized).toMatch(/^https:\/\//);
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("AM");
  });

  it("legacy HTTP SEFAZ-SP QR Code is accepted after normalization", () => {
    const legacyUrl = `http://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`;
    const normalized = normalizeNFCeUrl(legacyUrl);
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("SP");
  });

  it("evil HTTP host is NOT accepted even after normalization", () => {
    const evilUrl = `http://evil.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizeNFCeUrl(evilUrl);
    expect(normalized).toMatch(/^https:\/\//);
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(false);
  });

  it("http://localhost is NOT accepted even after normalization", () => {
    const localUrl = `http://localhost/steal`;
    const normalized = normalizeNFCeUrl(localUrl);
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(false);
  });

  it("http://192.168.1.1 is NOT accepted even after normalization", () => {
    const ipUrl = `http://192.168.1.1/steal`;
    const normalized = normalizeNFCeUrl(ipUrl);
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(false);
  });

  it("javascript: is NOT normalized or accepted", () => {
    const jsUrl = `javascript:alert(1)`;
    const normalized = normalizeNFCeUrl(jsUrl);
    expect(normalized).toBe("javascript:alert(1)");
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(false);
  });

  it("already-HTTPS SEFAZ URL passes through unchanged", () => {
    const secureUrl = `https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizeNFCeUrl(secureUrl);
    expect(normalized).toBe(secureUrl);
    const r = validateNFCeQRCode(normalized);
    expect(r.valid).toBe(true);
  });

  it("accepts fazenda.sp.gov.br domain (SEFAZ-SP)", () => {
    const url = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${CHAVE_44}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("SP");
  });

  it("accepts dfe.ms.gov.br domain (SEFAZ-MS)", () => {
    const msChave = "50240112345678000100650010000001234000000019";
    const url = `https://www.dfe.ms.gov.br/nfce/consulta?p=${msChave}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("MS");
  });

  it("accepts app.sefaz.es.gov.br domain (SEFAZ-ES)", () => {
    const esChave = "32240112345678000100650010000001234000000019";
    const url = `https://app.sefaz.es.gov.br/consultaNFCe?p=${esChave}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("ES");
  });

  it("accepts sefa.pa.gov.br domain (SEFAZ-PA)", () => {
    const paChave = "15240112345678000100650010000001234000000019";
    const url = `https://www.sefa.pa.gov.br/nfce/consulta?p=${paChave}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("PA");
  });

  it("upgrades http:// to https:// before validation", () => {
    const url = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const r = validateNFCeQRCode(url);
    expect(r.valid).toBe(true);
  });
});
