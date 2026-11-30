import { UF_POR_CODIGO_IBGE } from "@/constantes/uf";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import { TAMANHO_DA_CHAVE_DE_ACESSO } from "./constantes";

/**
 * Layout da chave de acesso (44 posições): UF (2 dígitos) + AAMM (4 dígitos) +
 * CNPJ (12 alfanuméricos + 2 verificadores numéricos) + 24 dígitos.
 */
const FORMATO_DA_CHAVE_DE_ACESSO = /^\d{6}[A-Z0-9]{12}\d{26}$/;

/** O CNPJ ocupa as posições 7–20 da chave (índices 6–19, base 0). */
const INICIO_DO_CNPJ = 6;
const FIM_DO_CNPJ = 20;

function validarChaveDeAcesso(chave: string): string {
  if (typeof chave !== "string" || chave.length !== TAMANHO_DA_CHAVE_DE_ACESSO) {
    throw new ErroDeValidacao(
      `Chave de acesso inválida: são esperados ${TAMANHO_DA_CHAVE_DE_ACESSO} caracteres.`,
    );
  }

  if (!FORMATO_DA_CHAVE_DE_ACESSO.test(chave)) {
    throw new ErroDeValidacao(
      "Chave de acesso inválida: formato não reconhecido (UF e data em dígitos, CNPJ com maiúsculas/números e verificador numérico).",
    );
  }

  return chave;
}

/**
 * Extrai o CNPJ da chave de acesso, sem formatação. A partir de julho de 2026
 * o CNPJ pode ter letras maiúsculas nas 12 primeiras posições (CNPJ
 * alfanumérico); os 2 verificadores continuam numéricos.
 */
export function cnpjPelaChaveDeAcesso(chave: string): string {
  return validarChaveDeAcesso(chave).slice(INICIO_DO_CNPJ, FIM_DO_CNPJ);
}

/** Extrai a sigla da UF a partir do código IBGE que abre a chave de acesso. */
export function ufPelaChaveDeAcesso(chave: string): string {
  const codigoDaUf = validarChaveDeAcesso(chave).slice(0, 2);
  const uf = UF_POR_CODIGO_IBGE[codigoDaUf];

  if (!uf) {
    throw new ErroDeValidacao(
      `Chave de acesso inválida: código de UF desconhecido (${codigoDaUf}).`,
    );
  }

  return uf;
}

/**
 * Mês de emissão derivado da chave no formato `MM/AAAA`. O dia não é derivável
 * da chave — a precisão honesta é o mês.
 */
export function mesDeEmissaoPelaChaveDeAcesso(chave: string): string {
  const chaveValida = validarChaveDeAcesso(chave);
  const mes = Number(chaveValida.slice(4, 6));

  if (mes < 1 || mes > 12) {
    throw new ErroDeValidacao(
      "Chave de acesso inválida: mês de emissão inexistente.",
    );
  }

  return `${String(mes).padStart(2, "0")}/${2000 + Number(chaveValida.slice(2, 4))}`;
}

/**
 * Indica se a chave pode ser usada para ler metadados (CNPJ, UF e mês): layout
 * de 44 posições, UF conhecida e mês plausível. Chaves antigas gravadas no
 * histórico podem não satisfazer isso; aí a ausência é legítima, não um erro.
 */
export function ehChaveDeAcessoValida(chave: string): boolean {
  if (typeof chave !== "string" || chave.length !== TAMANHO_DA_CHAVE_DE_ACESSO) {
    return false;
  }
  if (!FORMATO_DA_CHAVE_DE_ACESSO.test(chave)) return false;
  if (!UF_POR_CODIGO_IBGE[chave.slice(0, 2)]) return false;

  const mes = Number(chave.slice(4, 6));
  return mes >= 1 && mes <= 12;
}

/**
 * Chave do mês de emissão no formato `AAAA-MM`, ou `null` quando a chave não
 * segue o layout. O ano plausível começa em 2006, quando a NF-e de 44
 * posições passou a circular — a mesma regra do registro local da NFC-e.
 */
export function chaveDoMesDeEmissaoPelaChaveDeAcesso(chave: string): string | null {
  if (!ehChaveDeAcessoValida(chave)) return null;

  const ano = Number(chave.slice(2, 4));
  if (ano < 6) return null;

  return `20${String(ano).padStart(2, "0")}-${chave.slice(4, 6)}`;
}
