import type { NFCeValidationResult } from "./types";

const UF_MAP: Record<string, string> = {
  AC: "Acre",
  AL: "Alagoas",
  AP: "Amapá",
  AM: "Amazonas",
  BA: "Bahia",
  CE: "Ceará",
  DF: "Distrito Federal",
  ES: "Espírito Santo",
  GO: "Goiás",
  MA: "Maranhão",
  MT: "Mato Grosso",
  MS: "Mato Grosso do Sul",
  MG: "Minas Gerais",
  PA: "Pará",
  PB: "Paraíba",
  PR: "Paraná",
  PE: "Pernambuco",
  PI: "Piauí",
  RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul",
  RO: "Rondônia",
  RR: "Roraima",
  SC: "Santa Catarina",
  SP: "São Paulo",
  SE: "Sergipe",
  TO: "Tocantins",
};

const ACCESS_KEY_RE = /^\d{44}$/;

const SEFAZ_HOST_RE = /^(?:[a-z0-9-]+\.)?sefaz\.([a-z]{2})\.gov\.br$/i;

function extractAccessKey(pValue: string): string | null {
  const parts = pValue.split("|");
  const candidate = parts[0].trim();
  return ACCESS_KEY_RE.test(candidate) ? candidate : null;
}

function lookupStateName(uf: string): string {
  return UF_MAP[uf.toUpperCase()] ?? uf.toUpperCase();
}

export function validateNFCeQRCode(rawData: string): NFCeValidationResult {
  if (!rawData || rawData.length < 10) {
    return { valid: false, error: "QR Code vazio ou muito curto" };
  }

  // SECURITY FIX: Validar ausência de null bytes e caracteres de controle
  if (/[\x00-\x1f\x7f-\x9f]/.test(rawData)) {
    return { valid: false, error: "QR Code contém caracteres inválidos" };
  }

  let url: URL;
  try {
    url = new URL(rawData);
  } catch {
    return { valid: false, error: "QR Code não contém uma URL válida" };
  }

  // SECURITY FIX: Aceitar APENAS HTTPS (não HTTP)
  if (url.protocol !== "https:") {
    return { valid: false, error: "URL deve usar HTTPS (segurança obrigatória)" };
  }

  const hostMatch = SEFAZ_HOST_RE.exec(url.hostname);
  if (!hostMatch) {
    return {
      valid: false,
      error:
        "QR Code não é de uma NFC-e. Aponte para o QR Code de uma Nota Fiscal de Consumo Eletrônica.",
    };
  }

  const state = hostMatch[1].toUpperCase();

  // SECURITY FIX: Validar UF contra mapa de estados válidos
  if (!UF_MAP[state]) {
    return {
      valid: false,
      error: `Estado "${state}" não é válido. UF deve ser um dos: ${Object.keys(UF_MAP).join(", ")}`,
    };
  }

  if (!url.pathname.includes("NFCe")) {
    return { valid: false, error: "URL não corresponde a uma NFC-e" };
  }

  const pParam = url.searchParams.get("p");
  if (!pParam) {
    return {
      valid: false,
      error: "QR Code da NFC-e não contém o parâmetro de acesso",
    };
  }

  const accessKey = extractAccessKey(pParam);
  if (!accessKey) {
    return {
      valid: false,
      error: "Chave de acesso inválida no QR Code",
    };
  }

  return {
    valid: true,
    data: {
      accessKey,
      state,
      stateName: lookupStateName(state),
      url: rawData,
      raw: rawData,
    },
  };
}
