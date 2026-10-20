import { PRECO_MAXIMO, QUANTIDADE_MAXIMA } from "@/constantes/financeiro";

export { PRECO_MAXIMO, QUANTIDADE_MAXIMA };
export const TAMANHO_DA_CHAVE_DE_ACESSO = 44;
export const ENDPOINT_DA_API = "/api/lookup-nfce";
export const CONTAGEM_DE_TENTATIVAS_DE_QR = 5;
export const INTERVALO_ENTRE_TENTATIVAS_DE_QR_MS = 120;

export const UFS_DO_IBGE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA",
  "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE",
  "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE",
  "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT",
  "52": "GO", "53": "DF",
};

export const NOMES_DAS_UFS: Record<string, string> = {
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

export const REGEX_DE_HOST_DA_SEFAZ =
  /^(?:(?:www|www4|nfce|sistemas|app|sat|sistemas1)\.)*(?:sefaz|fazenda|dfe|sefa|sefaznet)\.([a-z]{2})\.gov\.br$/i;
