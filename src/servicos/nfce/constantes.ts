import { PRECO_MAXIMO, QUANTIDADE_MAXIMA } from "@/constantes/financeiro";
import { REGEX_DE_HOST_DA_SEFAZ } from "./hostDaSefaz";

export { PRECO_MAXIMO, QUANTIDADE_MAXIMA, REGEX_DE_HOST_DA_SEFAZ };
export { UF_POR_CODIGO_IBGE as UFS_DO_IBGE } from "@/constantes/uf";
export const TAMANHO_DA_CHAVE_DE_ACESSO = 44;
export const ENDPOINT_DA_API = "/api/lookup-nfce";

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
