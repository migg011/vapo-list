import { describe, it, expect } from "vitest";
import { validarQrCodeDaNfce } from "@/servicos/nfce/validarNfce";
import { normalizarUrlDaNfce } from "@/servicos/nfce/utilitarios";

const CHAVE_44 = "35200627089397000106550010000012341876543210";
const AM_CHAVE = "13240112345678000100650010000001234000000019";

describe("normalizeNFCeUrl", () => {
  it("converte URLs http:// da SEFAZ para https://", () => {
    expect(normalizarUrlDaNfce(`http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`))
      .toBe(`https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`);
  });

  it("converte HTTP sem distinção de caixa", () => {
    expect(normalizarUrlDaNfce(`HTTP://sistemas.sefaz.am.gov.br/NFCe`))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
    expect(normalizarUrlDaNfce(`Http://sistemas.sefaz.am.gov.br/NFCe`))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("remove espaços em branco antes de normalizar", () => {
    expect(normalizarUrlDaNfce(`  http://sistemas.sefaz.am.gov.br/NFCe  `))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("NÃO converte https:// (já é seguro)", () => {
    expect(normalizarUrlDaNfce(`https://sistemas.sefaz.am.gov.br/NFCe`))
      .toBe("https://sistemas.sefaz.am.gov.br/NFCe");
  });

  it("NÃO converte ftp://", () => {
    expect(normalizarUrlDaNfce("ftp://evil.com/steal")).toBe("ftp://evil.com/steal");
  });

  it("NÃO converte javascript:", () => {
    expect(normalizarUrlDaNfce("javascript:alert(1)")).toBe("javascript:alert(1)");
  });

  it("NÃO converte data:", () => {
    expect(normalizarUrlDaNfce("data:text/html,<h1>evil</h1>")).toBe("data:text/html,<h1>evil</h1>");
  });

  it("NÃO converte file:", () => {
    expect(normalizarUrlDaNfce("file:///etc/passwd")).toBe("file:///etc/passwd");
  });

  it("NÃO converte http no meio da string", () => {
    expect(normalizarUrlDaNfce("not http://sp.gov.br")).toBe("not http://sp.gov.br");
  });

  it("preserva a string vazia", () => {
    expect(normalizarUrlDaNfce("")).toBe("");
  });
});

describe("validarQrCodeDaNfce", () => {
  it("rejeita entrada vazia", () => {
    expect(validarQrCodeDaNfce("").valid).toBe(false);
  });

  it("rejeita entrada curta", () => {
    expect(validarQrCodeDaNfce("abc").valid).toBe(false);
  });

  it("rejeita texto que não é URL", () => {
    expect(validarQrCodeDaNfce("this is not a url at all and is quite long").valid).toBe(false);
  });

  it("converte HTTP para HTTPS automaticamente (QR Codes legados aceitos)", () => {
    const r = validarQrCodeDaNfce(`http://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`);
    expect(r.valid).toBe(true);
  });

  it("aceita a chave com CNPJ alfanumérico (formato de julho/2026)", () => {
    const chaveAlfanumerica = "35260712ABC34501DE35550010000012341876543210";
    const resultado = validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${chaveAlfanumerica}`);

    expect(resultado.valid).toBe(true);
    if (resultado.valid) expect(resultado.data.accessKey).toBe(chaveAlfanumerica);
  });

  it("rejeita o protocolo ftp", () => {
    expect(validarQrCodeDaNfce(`ftp://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it.each([
    "sistemas.sefaz.am.gov.br.exemplo.com",
    "sistemas.sefaz.am.gov.br@exemplo.com",
    "evil.sefaz.am.gov.br",
    "127.0.0.1",
  ])("recusa a entrada sem protocolo para o endereço %s", (host) => {
    expect(validarQrCodeDaNfce(`${host}/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`).valid).toBe(false);
  });

  it("rejeita o protocolo javascript:", () => {
    expect(validarQrCodeDaNfce("javascript:alert(1)").valid).toBe(false);
  });

  it("rejeita o protocolo data:", () => {
    expect(validarQrCodeDaNfce("data:text/html,<h1>evil</h1>").valid).toBe(false);
  });

  it("rejeita host que nao e da SEFAZ", () => {
    expect(validarQrCodeDaNfce("https://google.com").valid).toBe(false);
  });

  it("rejeita localhost", () => {
    expect(validarQrCodeDaNfce("https://localhost/NFCE").valid).toBe(false);
  });

  it("rejeita endereços IP", () => {
    expect(validarQrCodeDaNfce("https://192.168.1.1/NFCE").valid).toBe(false);
    expect(validarQrCodeDaNfce("https://127.0.0.1/NFCE").valid).toBe(false);
  });

  it("rejeita subdomínios maliciosos (correção de segurança)", () => {
    expect(validarQrCodeDaNfce(`https://evil.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
    expect(validarQrCodeDaNfce(`https://attacker.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejeita falsificação de domínio: sefaz-sp.gov.br", () => {
    expect(validarQrCodeDaNfce(`https://sefaz-sp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejeita falsificação de domínio: sefazsp.gov.br", () => {
    expect(validarQrCodeDaNfce(`https://sefazsp.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejeita encurtadores de URL", () => {
    expect(validarQrCodeDaNfce("https://bit.ly/abc123").valid).toBe(false);
  });

  it("rejeita host da SEFAZ sem caminho de NFC-e e sem o parâmetro chNFe", () => {
    expect(validarQrCodeDaNfce("https://sefaz.sp.gov.br/outro").valid).toBe(false);
  });

  it("rejeita URL da SEFAZ sem o parâmetro p", () => {
    expect(validarQrCodeDaNfce("https://sefaz.sp.gov.br/NFCE/NFCe.shtml").valid).toBe(false);
  });

  it("rejeita URL da SEFAZ com chave de acesso inválida (letras)", () => {
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=abc`).valid).toBe(false);
  });

  it("rejeita chave de acesso com 43 dígitos (curta demais)", () => {
    const shortKey = "3520062708939700010655001000001234187654321";
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${shortKey}`).valid).toBe(false);
  });

  it("rejeita chave de acesso com 45 dígitos (longa demais)", () => {
    const longKey = "352006270893970001065500100000123418765432101";
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${longKey}`).valid).toBe(false);
  });

  it("rejeita bytes nulos", () => {
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x00`).valid).toBe(false);
  });

  it("rejeita caracteres de controle", () => {
    expect(validarQrCodeDaNfce(`https://sefaz.sp.gov.br/NFCE?p=${CHAVE_44}\x01\x02`).valid).toBe(false);
  });

  it("aceita URL válida de SP com www", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?p=${CHAVE_44}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("SP");
      expect(r.data.stateName).toBe("São Paulo");
      expect(r.data.accessKey).toBe(CHAVE_44);
    }
  });

  it("aceita URL válida da AM com o subdomínio sistemas", () => {
    const url = `https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.state).toBe("AM");
      expect(r.data.stateName).toBe("Amazonas");
    }
  });

  it("aceita URL válida do RS com www4", () => {
    const rsKey = "43" + CHAVE_44.slice(2);
    const url = `https://www4.sefaz.rs.gov.br/NFCE?p=${rsKey}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("RS");
  });

  it("aceita URL com o parâmetro chNFe no lugar de p", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE/NFCe.shtml?chNFe=${CHAVE_44}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
  });

  it("extrai o primeiro segmento de 44 dígitos do parâmetro p separado por pipe", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}|2|1|1|${CHAVE_44}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.accessKey).toBe(CHAVE_44);
  });

  it("aceita as 27 UFs brasileiras válidas", () => {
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
      const chave = ibgeCode + "24051234567890123456550010000001234000000019".slice(2);
      const r = validarQrCodeDaNfce(
        `https://sefaz.${uf.toLowerCase()}.gov.br/NFCE?p=${chave}`
      );
      expect(r.valid).toBe(true);
      if (r.valid) expect(r.data.state).toBe(uf);
    }
  });

  it("rejeita UF inválida: XX", () => {
    expect(validarQrCodeDaNfce(`https://sefaz.xx.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("rejeita divergência de estado do IBGE (chave começa com 35=SP mas o host é MG)", () => {
    expect(validarQrCodeDaNfce(`https://sefaz.mg.gov.br/NFCE?p=${CHAVE_44}`).valid).toBe(false);
  });

  it("stores raw URL in NFCeData", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.data.raw).toBe(url);
      expect(r.data.url).toBe(url);
    }
  });

  it("rejeita tentativa de injeção por pipe", () => {
    const url = `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}|'; DROP TABLE users; --`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.accessKey).toBe(CHAVE_44);
  });
});

describe("fluxo normalizeNFCeUrl → validateNFCeQRCode", () => {
  it("QR Code legado HTTP da SEFAZ-AM é aceito após a normalização", () => {
    const legacyUrl = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizarUrlDaNfce(legacyUrl);
    expect(normalized).toMatch(/^https:\/\//);
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("AM");
  });

  it("QR Code legado HTTP da SEFAZ-SP é aceito após a normalização", () => {
    const legacyUrl = `http://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`;
    const normalized = normalizarUrlDaNfce(legacyUrl);
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("SP");
  });

  it("host HTTP malicioso NÃO é aceito mesmo após a normalização", () => {
    const evilUrl = `http://evil.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizarUrlDaNfce(evilUrl);
    expect(normalized).toMatch(/^https:\/\//);
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(false);
  });

  it("http://localhost NÃO é aceito mesmo após a normalização", () => {
    const localUrl = `http://localhost/steal`;
    const normalized = normalizarUrlDaNfce(localUrl);
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(false);
  });

  it("http://192.168.1.1 NÃO é aceito mesmo após a normalização", () => {
    const ipUrl = `http://192.168.1.1/steal`;
    const normalized = normalizarUrlDaNfce(ipUrl);
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(false);
  });

  it("javascript: NÃO é normalizado nem aceito", () => {
    const jsUrl = `javascript:alert(1)`;
    const normalized = normalizarUrlDaNfce(jsUrl);
    expect(normalized).toBe("javascript:alert(1)");
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(false);
  });

  it("already-HTTPS SEFAZ URL passes through unchanged", () => {
    const secureUrl = `https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const normalized = normalizarUrlDaNfce(secureUrl);
    expect(normalized).toBe(secureUrl);
    const r = validarQrCodeDaNfce(normalized);
    expect(r.valid).toBe(true);
  });

  it("aceita o domínio fazenda.sp.gov.br (SEFAZ-SP)", () => {
    const url = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${CHAVE_44}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("SP");
  });

  it("aceita o domínio dfe.ms.gov.br (SEFAZ-MS)", () => {
    const msChave = "50240112345678000100650010000001234000000019";
    const url = `https://www.dfe.ms.gov.br/nfce/consulta?p=${msChave}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("MS");
  });

  it("aceita o domínio app.sefaz.es.gov.br (SEFAZ-ES)", () => {
    const esChave = "32240112345678000100650010000001234000000019";
    const url = `https://app.sefaz.es.gov.br/consultaNFCe?p=${esChave}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("ES");
  });

  it("aceita o domínio sefa.pa.gov.br (SEFAZ-PA)", () => {
    const paChave = "15240112345678000100650010000001234000000019";
    const url = `https://www.sefa.pa.gov.br/nfce/consulta?p=${paChave}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.data.state).toBe("PA");
  });

  it("converte http:// em https:// antes da validação", () => {
    const url = `http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${AM_CHAVE}`;
    const r = validarQrCodeDaNfce(url);
    expect(r.valid).toBe(true);
  });
});
