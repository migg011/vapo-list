import {
  cnpjPelaChaveDeAcesso,
  ehChaveDeAcessoValida,
  mesDeEmissaoPelaChaveDeAcesso,
  ufPelaChaveDeAcesso,
} from "./chaveDeAcesso";

/**
 * Portal público de consulta por UF. Só entra aqui o endereço que o projeto
 * consegue garantir; sem portal mapeado, a nota mostra os dados salvos e a
 * chave copiável, mas não inventa um link.
 */
const PORTAL_DE_CONSULTA_POR_UF: Readonly<Record<string, string>> = {
  SP: "https://www.nfce.fazenda.sp.gov.br/consulta",
};

export interface MetadadosDaChaveDeAcesso {
  chaveDeAcesso: string;
  cnpj: string;
  uf: string;
  /** Mês de emissão no formato `MM/AAAA` (o dia não é derivável da chave). */
  mesDeEmissao: string;
  urlDeConsultaNaSefaz?: string;
}

/**
 * Lê CNPJ, UF e mês da chave de acesso. Devolve `null` quando a chave gravada
 * no histórico não segue o layout atual — ausência legítima (notas antigas),
 * não falha: a tela mostra o que existe, sem quebrar.
 */
export function metadadosDaChaveDeAcesso(
  chave: string,
): MetadadosDaChaveDeAcesso | null {
  if (!ehChaveDeAcessoValida(chave)) return null;

  const uf = ufPelaChaveDeAcesso(chave);
  const portal = PORTAL_DE_CONSULTA_POR_UF[uf];

  return {
    chaveDeAcesso: chave,
    cnpj: cnpjPelaChaveDeAcesso(chave),
    uf,
    mesDeEmissao: mesDeEmissaoPelaChaveDeAcesso(chave),
    ...(portal
      ? { urlDeConsultaNaSefaz: `${portal}?q=${encodeURIComponent(chave)}` }
      : {}),
  };
}
