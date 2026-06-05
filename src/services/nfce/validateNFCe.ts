import type { NFCeValidationResult } from "./types";
import {
  UF_NAMES,
  SEFAZ_HOST_RE,
  ACCESS_KEY_LENGTH,
} from "./constants";

const ACCESS_KEY_RE = /^\d{44}$/;

function extractAccessKey(pValue: string): string | null {
  const parts = pValue.split("|");
  const candidate = parts[0].trim();
  return ACCESS_KEY_RE.test(candidate) ? candidate : null;
}

function lookupStateName(uf: string): string {
  return UF_NAMES[uf.toUpperCase()] ?? uf.toUpperCase();
}

export function validateNFCeQRCode(rawData: string): NFCeValidationResult {
  if (!rawData || rawData.length < 10) {
    return { valid: false, error: "QR Code vazio ou muito curto" };
  }

  for (let i = 0; i < rawData.length; i++) {
    const code = rawData.charCodeAt(i);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      return { valid: false, error: "QR Code contém caracteres inválidos" };
    }
  }

  let normalized = rawData.trim();
  if (/^http:\/\//i.test(normalized)) {
    normalized = "https://" + normalized.slice(7);
  }

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return { valid: false, error: "QR Code não contém uma URL válida" };
  }

  if (url.protocol !== "https:") {
    return { valid: false, error: "URL deve usar HTTPS" };
  }

  if (url.hostname === "localhost" || /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(url.hostname)) {
    return { valid: false, error: "URL não pode apontar para localhost ou IP" };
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

  if (!UF_NAMES[state]) {
    return {
      valid: false,
      error: `Estado "${state}" não é uma UF válida`,
    };
  }

  if (
    !url.pathname.toLowerCase().includes("nfce") &&
    !url.pathname.toLowerCase().includes("qrcode") &&
    !url.searchParams.has("chNFe") &&
    !url.searchParams.has("p")
  ) {
    return { valid: false, error: "URL não corresponde a uma NFC-e" };
  }

  const pParam = url.searchParams.get("p") ?? url.searchParams.get("chNFe");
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

  if (accessKey.length !== ACCESS_KEY_LENGTH) {
    return {
      valid: false,
      error: `Chave de acesso deve ter ${ACCESS_KEY_LENGTH} dígitos`,
    };
  }

  const firstTwo = accessKey.slice(0, 2);
  const ibgeState = UF_IBGE_LOOKUP[firstTwo];
  if (ibgeState && ibgeState !== state) {
    return {
      valid: false,
      error: `Chave de acesso pertence ao estado ${ibgeState}, não ${state}`,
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

const UF_IBGE_LOOKUP: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA",
  "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE",
  "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE",
  "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT",
  "52": "GO", "53": "DF",
};
