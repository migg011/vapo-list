/**
 * Tradução entre o documento do Firestore e o domínio (AGENTS §3.4).
 *
 * Durante a janela de migração (2 semanas) o app ESCREVE o schema novo e
 * LÊ os dois: o nome novo tem prioridade, o antigo é o plano B. Depois da
 * janela, o leitor do schema antigo pode ser removido.
 */

import {
  CAMPOS_DA_SALA,
  CAMPOS_DA_NOTA_FISCAL,
  CAMPOS_DA_SALA_DO_USUARIO,
  CAMPOS_DO_APELIDO,
  CAMPOS_DO_DICIONARIO,
  CAMPOS_DO_HISTORICO,
  CAMPOS_DO_ITEM,
  CAMPOS_DO_ITEM_HISTORICO,
  CAMPOS_DO_MAPEAMENTO,
  CAMPOS_DO_PARTICIPANTE,
  CAMPOS_DO_TOTAL_DE_CATEGORIA,
  COLECAO_DE_DICIONARIO,
  COLECAO_DE_ITENS,
  COLECAO_DE_MAPEAMENTOS,
  COLECAO_DE_PERFIS,
  SUBCOLECAO_DE_SALAS_DO_PERFIL,
  SUBDOCUMENTOS,
  VALOR_DA_ORIGEM,
  VALOR_DO_STATUS,
  VALOR_DO_STATUS_DA_SALA,
} from "./esquema";
import type { MapeamentoDeCampos } from "./esquema";

/* ---------- campos ---------- */

/**
 * Documento persistido -> domínio. Lê o nome novo e, se não houver, o antigo.
 * Um campo presente com valor `null` continua `null` (a presença do campo
 * decide, não o valor).
 */
export function dominioDoDocumento(
  documento: Record<string, unknown>,
  mapa: MapeamentoDeCampos,
): Record<string, unknown> {
  const dominio: Record<string, unknown> = {};
  const nomesNovos = new Set(Object.values(mapa));

  for (const [chaveDoDominio, nomePersistido] of Object.entries(mapa)) {
    if (nomePersistido in documento) {
      dominio[chaveDoDominio] = documento[nomePersistido];
    } else if (chaveDoDominio in documento) {
      dominio[chaveDoDominio] = documento[chaveDoDominio];
    }
  }

  // o que não está no mapa passa intacto (id, eans, campos futuros)
  for (const [chave, valor] of Object.entries(documento)) {
    if (chave in dominio || nomesNovos.has(chave)) continue;
    dominio[chave] = valor;
  }

  return dominio;
}

/** Domínio -> documento persistido (sempre o nome novo). */
export function documentoDoDominio(
  dominio: Record<string, unknown>,
  mapa: MapeamentoDeCampos,
): Record<string, unknown> {
  const documento: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(dominio)) {
    documento[nomeDoCampo(chave, mapa)] = valor;
  }
  return documento;
}

/**
 * O nome persistido de um campo. Uma chave com PONTO é um caminho dentro de
 * um mapa (`customCategories.leite`): só o prefixo é renomeado, o resto do
 * caminho continua igual.
 */
function nomeDoCampo(chave: string, mapa: MapeamentoDeCampos): string {
  const ponto = chave.indexOf(".");
  if (ponto < 0) return mapa[chave] ?? chave;
  const prefixo = chave.slice(0, ponto);
  const resto = chave.slice(ponto);
  return `${mapa[prefixo] ?? prefixo}${resto}`;
}

/* ---------- valores de enum ---------- */

function inverter(mapa: Record<string, string>): Record<string, string> {
  const invertido: Record<string, string> = {};
  for (const [antigo, novo] of Object.entries(mapa)) invertido[novo] = antigo;
  return invertido;
}

const REVERSO_DO_STATUS = inverter(VALOR_DO_STATUS);
const REVERSO_DA_ORIGEM = inverter(VALOR_DA_ORIGEM);
const REVERSO_DO_STATUS_DA_SALA = inverter(VALOR_DO_STATUS_DA_SALA);

/** Domínio -> persistido (aceita o valor novo e o antigo na leitura). */
function valorDoEnum(
  valor: unknown,
  mapa: Record<string, string>,
): unknown {
  if (typeof valor !== "string") return valor;
  if (valor in mapa) return mapa[valor];
  return valor;
}

function enumDoDocumento(
  valor: unknown,
  mapa: Record<string, string>,
  reverso: Record<string, string>,
): unknown {
  if (typeof valor !== "string") return valor;
  if (valor in reverso) return reverso[valor];
  return valor;
}

export const statusParaODocumento = (valor: unknown): unknown =>
  valorDoEnum(valor, VALOR_DO_STATUS);
export const statusDoDocumento = (valor: unknown): unknown =>
  enumDoDocumento(valor, VALOR_DO_STATUS, REVERSO_DO_STATUS);

export const origemParaODocumento = (valor: unknown): unknown =>
  valorDoEnum(valor, VALOR_DA_ORIGEM);
export const origemDoDocumento = (valor: unknown): unknown =>
  enumDoDocumento(valor, VALOR_DA_ORIGEM, REVERSO_DA_ORIGEM);

export const statusDaSalaParaODocumento = (valor: unknown): unknown =>
  valorDoEnum(valor, VALOR_DO_STATUS_DA_SALA);
export const statusDaSalaDoDocumento = (valor: unknown): unknown =>
  enumDoDocumento(valor, VALOR_DO_STATUS_DA_SALA, REVERSO_DO_STATUS_DA_SALA);

/* ---------- o mapa a partir do caminho ---------- */

/**
 * Descobre o tipo de documento a partir do caminho persistido, para traduzir
 * sem o caller dizer qual é. O caminho é o mesmo que vai para o Firestore:
 * `salas/{sala}/itens/{item}`, `salas/{sala}`, `salas/{sala}/historico/{mes}`,
 * `mapeamentosProduto/{chave}`, `dicionarioSemantico/{impressao}`.
 */
export function mapaDoCaminho(caminho: string): MapeamentoDeCampos | null {
  const segmentos = caminho.split("/");

  if (segmentos[0] === COLECAO_DE_MAPEAMENTOS.novo || segmentos[0] === COLECAO_DE_MAPEAMENTOS.antigo) {
    return CAMPOS_DO_MAPEAMENTO;
  }
  if (segmentos[0] === COLECAO_DE_DICIONARIO.novo || segmentos[0] === COLECAO_DE_DICIONARIO.antigo) {
    return CAMPOS_DO_DICIONARIO;
  }

  // perfis/{usuario}/salas/{sala} — o índice privado de salas
  if (
    segmentos[0] === COLECAO_DE_PERFIS &&
    segmentos.length === 4 &&
    segmentos[2] === SUBCOLECAO_DE_SALAS_DO_PERFIL
  ) {
    return CAMPOS_DA_SALA_DO_USUARIO;
  }

  // salas/{sala}/...
  if (segmentos[0] !== "salas" || segmentos.length < 2) return null;

  if (segmentos.length === 2) return CAMPOS_DA_SALA;
  if (segmentos[2] === "participantes") return CAMPOS_DO_PARTICIPANTE;
  if (segmentos[2] === "historico") return CAMPOS_DO_HISTORICO;
  if (segmentos[2] === "apelidos") return CAMPOS_DO_APELIDO;
  if (segmentos[2] === COLECAO_DE_ITENS.novo || segmentos[2] === COLECAO_DE_ITENS.antigo) {
    return CAMPOS_DO_ITEM;
  }
  return null;
}

/** O mapa do item congelado dentro do histórico. */
export const MAPA_DO_ITEM_DO_HISTORICO = CAMPOS_DO_ITEM_HISTORICO;
/** O mapa de cada entrada do total por categoria. */
export const MAPA_DO_TOTAL_DE_CATEGORIA = CAMPOS_DO_TOTAL_DE_CATEGORIA;

/**
 * Traduz um payload do domínio para o documento, já com o mapa certo
 * (deduzido do caminho) e os valores de enum convertidos.
 *
 * A ordem importa: os valores são convertidos no DOMÍNIO (onde as chaves
 * ainda são as de domínio) e só depois as chaves viram nome de campo.
 */
export function payloadParaODocumento(
  caminho: string,
  dominio: Record<string, unknown>,
): Record<string, unknown> {
  const mapa = mapaDoCaminho(caminho);
  if (!mapa) return { ...dominio };

  const comValores: Record<string, unknown> = { ...dominio };

  // o status do item e o status da sala são conjuntos diferentes
  if (mapa === CAMPOS_DA_SALA) {
    if ("status" in comValores) comValores.status = statusDaSalaParaODocumento(comValores.status);
  } else if ("status" in comValores) {
    comValores.status = statusParaODocumento(comValores.status);
  }

  if ("source" in comValores) comValores.source = origemParaODocumento(comValores.source);

  return traduzirSubdocumentos(
    documentoDoDominio(comValores, mapa),
    mapa,
    true,
  );
}

/**
 * O caminho inverso: documento persistido -> domínio, aceitando o schema
 * novo e o antigo (o novo tem prioridade).
 */
export function documentoParaODominio(
  caminho: string,
  documento: Record<string, unknown>,
): Record<string, unknown> {
  const mapa = mapaDoCaminho(caminho);
  if (!mapa) return { ...documento };

  const dominio = dominioDoDocumento(documento, mapa);

  if (mapa === CAMPOS_DA_SALA) {
    if ("status" in dominio) dominio.status = statusDaSalaDoDocumento(dominio.status);
  } else if ("status" in dominio) {
    dominio.status = statusDoDocumento(dominio.status);
  }

  if ("source" in dominio) dominio.source = origemDoDocumento(dominio.source);

  return traduzirSubdocumentos(dominio, mapa, false);
}

/* ---------- as estruturas aninhadas ---------- */

/** O tipo de cada mapa (para achar as estruturas aninhadas). */
const CHAVE_DO_TIPO = new Map<MapeamentoDeCampos, string>([
  [CAMPOS_DA_NOTA_FISCAL, "notaFiscal"],
  [CAMPOS_DO_ITEM, "item"],
  [CAMPOS_DA_SALA, "sala"],
  [CAMPOS_DO_PARTICIPANTE, "participante"],
  [CAMPOS_DA_SALA_DO_USUARIO, "salaDoUsuario"],
  [CAMPOS_DO_HISTORICO, "historico"],
  [CAMPOS_DO_ITEM_HISTORICO, "itemDoHistorico"],
  [CAMPOS_DO_TOTAL_DE_CATEGORIA, "totalDeCategoria"],
  [CAMPOS_DO_MAPEAMENTO, "mapeamento"],
  [CAMPOS_DO_DICIONARIO, "dicionario"],
]);

/**
 * Traduz um subdocumento: os campos E os valores de enum (o status do item
 * congelado também muda de valor).
 */
function traduzirSubdocumento(
  dados: Record<string, unknown>,
  mapa: MapeamentoDeCampos,
  paraODocumento: boolean,
): Record<string, unknown> {
  const comValores = { ...dados };
  if ("status" in comValores) {
    comValores.status = paraODocumento
      ? statusParaODocumento(comValores.status)
      : statusDoDocumento(comValores.status);
  }
  if ("source" in comValores) {
    comValores.source = paraODocumento
      ? origemParaODocumento(comValores.source)
      : origemDoDocumento(comValores.source);
  }
  const traduzido = paraODocumento
    ? documentoDoDominio(comValores, mapa)
    : dominioDoDocumento(comValores, mapa);
  return traduzirSubdocumentos(traduzido, mapa, paraODocumento);
}

/**
 * Traduz as estruturas aninhadas (os itens congelados e os totais por
 * categoria do histórico). O app e o script usam a MESMA descrição
 * (`esquema.ts`), então os dois lados nunca divergem.
 */
function traduzirSubdocumentos(
  dados: Record<string, unknown>,
  mapa: MapeamentoDeCampos,
  paraODocumento: boolean,
): Record<string, unknown> {
  const descricoes = SUBDOCUMENTOS[CHAVE_DO_TIPO.get(mapa) ?? ""];
  if (!descricoes) return dados;

  const traduzido = { ...dados };
  for (const descricao of descricoes) {
    // o nome do campo aninhado tambem muda (items -> itens, no historico)
    const nomeDoCampo = paraODocumento
      ? (mapa[descricao.chave] ?? descricao.chave)
      : descricao.chave;

    const valor = traduzido[nomeDoCampo] ?? (paraODocumento ? undefined : dados[descricao.chave]);
    if (valor === undefined || valor === null) continue;

    if (descricao.porChave) {
      if (typeof valor !== "object") continue;
      traduzido[nomeDoCampo] = Object.fromEntries(
        Object.entries(valor as Record<string, unknown>).map(([id, entrada]) => [
          id,
          traduzirSubdocumento(entrada as Record<string, unknown>, descricao.mapa, paraODocumento),
        ]),
      );
    } else if (Array.isArray(valor)) {
      traduzido[nomeDoCampo] = valor.map((entrada) =>
        traduzirSubdocumento(entrada as Record<string, unknown>, descricao.mapa, paraODocumento),
      );
    }
  }
  return traduzido;
}
