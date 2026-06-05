import { MAX_PRICE, MAX_QTY } from "@/constants/financial";

export { MAX_PRICE, MAX_QTY };
export const ACCESS_KEY_LENGTH = 44;
export const API_ENDPOINT = "/api/lookup-nfce";
export const FETCH_TIMEOUT_MS = 8000;
export const MAX_RESPONSE_BYTES = 512_000;
export const MIN_HTML_LENGTH = 200;
export const QR_FPS = 10;
export const QR_BOX_SIZE = 250;
export const QR_BOX_RATIO = 0.75;
export const QR_ASPECT_RATIO = 1.0;
export const QR_MULTI_ATTEMPT_COUNT = 5;
export const QR_MULTI_ATTEMPT_DELAY_MS = 120;
export const QR_PHOTO_CANDIDATE_SIZE = 200;
export const QR_PHOTO_MAX_REGIONS = 12;
export const QR_PHOTO_SCAN_SIZE = 150;

export const UF_IBGE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA",
  "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE",
  "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE",
  "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT",
  "52": "GO", "53": "DF",
};

export const UF_NAMES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas",
  BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão",
  MT: "Mato Grosso", MS: "Mato Grosso do Sul",
  MG: "Minas Gerais", PA: "Pará", PB: "Paraíba",
  PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima",
  SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe",
  TO: "Tocantins",
};

export const ALLOWED_SEFAZ_SUBDOMAINS = [
  "sefaz",
  "www",
  "www4",
  "nfce",
  "sistemas",
];

export const SEFAZ_HOST_RE =
  /^(?:(?:www|www4|nfce|sistemas|app|sat|sistemas1)\.)*(?:sefaz|fazenda|dfe|sefa|sefaznet)\.([a-z]{2})\.gov\.br$/i;
