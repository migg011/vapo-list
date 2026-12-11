import { ErroDeValidacao } from "@/servicos/erros/erros";
import {
  COLECAO_DE_PERFIS,
  SUBCOLECAO_DE_SALAS_DO_PERFIL,
} from "./esquema";

/**
 * Único ponto que conhece os caminhos persistidos do Firestore (AGENTS §3.4).
 * Os VALORES permanecem em inglês até a migração de dados da fase 14 (janela
 * de 2 semanas nas rules aceitando os dois esquemas); identificadores novos
 * já nascem em PT-BR.
 */

export const COLECAO_SALAS = "salas";
// Sprint 16: a escrita vai para os nomes novos; as constantes ANTIGA ficam
// para a leitura de transição (dual-read) enquanto houver dado só lá.
export const SUBCOLECAO_ITENS = "itens";
export const SUBCOLECAO_ITENS_ANTIGA = "items";
export const SUBCOLECAO_HISTORICO = "historico";
export const SUBCOLECAO_PARTICIPANTES = "participantes";
export const SUBCOLECAO_BLOQUEIOS = "bloqueios";
export const SUBCOLECAO_PRESENCAS = "presencas";
export const SUBCOLECAO_APELIDOS = "apelidos";
export const SUBCOLECAO_HISTORICO_DE_QR = "historicoDeQr";
export const COLECAO_MAPEAMENTOS_DE_PRODUTO = "mapeamentosProduto";
export const COLECAO_MAPEAMENTOS_DE_PRODUTO_ANTIGA = "product_mappings";
export const COLECAO_DICIONARIO_SEMANTICO = "dicionarioSemantico";
export const COLECAO_DICIONARIO_SEMANTICO_ANTIGA = "semanticDictionary";

function montarSegmento(valor: string | null | undefined, origem: string): string {
  // String(valor) reproduz os template literals atuais (null -> "null"):
  // quem chama sem sala pronta continua escrevendo o mesmo caminho de antes.
  const texto = String(valor);
  if (texto.length === 0) {
    throw new ErroDeValidacao(`Segmento de caminho vazio ao montar ${origem}.`);
  }
  if (texto.includes("/")) {
    throw new ErroDeValidacao(
      `Segmento de caminho com barra ao montar ${origem}: "${texto}".`,
    );
  }
  return texto;
}

function montarSegmentos(
  origem: string,
  ...partes: (string | null | undefined)[]
): string[] {
  return partes.map((parte) => montarSegmento(parte, origem));
}

function montarCaminho(
  origem: string,
  ...partes: (string | null | undefined)[]
): string {
  return montarSegmentos(origem, ...partes).join("/");
}

/*
 * Segmentos para doc()/collection() variádicos. O retorno é TUPLA (e não
 * string[]): o TS exige tupla para spread ocupar o parâmetro fixo `path`,
 * senão a resolução cai no overload errado e exige CollectionReference.
 */

export const segmentosDoItem = (
  salaId: string | null | undefined,
  itemId: string | null | undefined,
): [string, string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDoItem"),
  SUBCOLECAO_ITENS,
  montarSegmento(itemId, "segmentosDoItem"),
];

export const segmentosDoHistorico = (
  salaId: string | null | undefined,
  mesId: string | null | undefined,
): [string, string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDoHistorico"),
  SUBCOLECAO_HISTORICO,
  montarSegmento(mesId, "segmentosDoHistorico"),
];

export const segmentosDoParticipante = (
  salaId: string | null | undefined,
  usuarioId: string | null | undefined,
): [string, string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDoParticipante"),
  SUBCOLECAO_PARTICIPANTES,
  montarSegmento(usuarioId, "segmentosDoParticipante"),
];

export const segmentosDaSubcolecao = (
  salaId: string | null | undefined,
  subcolecao: string | null | undefined,
): [string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDaSubcolecao"),
  montarSegmento(subcolecao, "segmentosDaSubcolecao"),
];

export const segmentosDaColecaoDeItens = (
  salaId: string | null | undefined,
): [string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDaColecaoDeItens"),
  SUBCOLECAO_ITENS,
];

export const segmentosDaColecaoDeItensAntiga = (
  salaId: string | null | undefined,
): [string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDaColecaoDeItensAntiga"),
  SUBCOLECAO_ITENS_ANTIGA,
];

export const segmentosDaColecaoDeHistorico = (
  salaId: string | null | undefined,
): [string, string, string] => [
  COLECAO_SALAS,
  montarSegmento(salaId, "segmentosDaColecaoDeHistorico"),
  SUBCOLECAO_HISTORICO,
];

export const segmentosDaColecaoDeParticipantes = (idDaSala: string): [string, string, string] =>
  segmentosDaSubcolecao(idDaSala, SUBCOLECAO_PARTICIPANTES);

export const segmentosDaColecaoDeBloqueios = (idDaSala: string): [string, string, string] =>
  segmentosDaSubcolecao(idDaSala, SUBCOLECAO_BLOQUEIOS);

export const segmentosDoBloqueio = (idDaSala: string, uid: string): [string, string, string, string] =>
  [...segmentosDaColecaoDeBloqueios(idDaSala), montarSegmento(uid, "segmentosDoBloqueio")];

export const segmentosDaColecaoDePresencas = (idDaSala: string): [string, string, string] =>
  segmentosDaSubcolecao(idDaSala, SUBCOLECAO_PRESENCAS);

export const segmentosDaPresenca = (idDaSala: string, idDaSessao: string): [string, string, string, string] =>
  [...segmentosDaColecaoDePresencas(idDaSala), montarSegmento(idDaSessao, "segmentosDaPresenca")];

export const segmentosDaColecaoDeApelidos = (idDaSala: string): [string, string, string] =>
  segmentosDaSubcolecao(idDaSala, SUBCOLECAO_APELIDOS);

export const segmentosDoApelido = (
  idDaSala: string,
  chaveDoApelido: string,
): [string, string, string, string] =>
  [...segmentosDaColecaoDeApelidos(idDaSala), montarSegmento(chaveDoApelido, "segmentosDoApelido")];

export const segmentosDaColecaoDeHistoricoDeQr = (idDaSala: string): [string, string, string] =>
  segmentosDaSubcolecao(idDaSala, SUBCOLECAO_HISTORICO_DE_QR);

export const segmentosDoRegistroDeQr = (
  idDaSala: string,
  chaveDeAcesso: string,
): [string, string, string, string] =>
  [...segmentosDaColecaoDeHistoricoDeQr(idDaSala), montarSegmento(chaveDeAcesso, "segmentosDoRegistroDeQr")];

/* ---------- índice privado de salas (perfil do usuário) ---------- */

export const segmentosDasSalasDoPerfil = (
  usuarioId: string | null | undefined,
): [string, string, string] => [
  COLECAO_DE_PERFIS,
  montarSegmento(usuarioId, "segmentosDasSalasDoPerfil"),
  SUBCOLECAO_DE_SALAS_DO_PERFIL,
];

export const segmentosDaIdentidade = (uid: string): [string, string] =>
  ["identidades", montarSegmento(uid, "segmentosDaIdentidade")];

export const segmentosDoNomeFixo = (nomeFixo: string): [string, string] =>
  ["nomesFixos", montarSegmento(nomeFixo, "segmentosDoNomeFixo")];

export const segmentosDaSalaDoPerfil = (
  usuarioId: string | null | undefined,
  salaId: string | null | undefined,
): [string, string, string, string] => [
  ...segmentosDasSalasDoPerfil(usuarioId),
  montarSegmento(salaId, "segmentosDaSalaDoPerfil"),
];

/* ---------- caminhos em string (fila offline, métricas, batches) ---------- */

export const caminhoDaSala = (salaId: string | null | undefined): string =>
  montarCaminho("caminhoDaSala", COLECAO_SALAS, salaId);

export const caminhoDoItem = (
  salaId: string | null | undefined,
  itemId: string | null | undefined,
): string =>
  montarCaminho("caminhoDoItem", COLECAO_SALAS, salaId, SUBCOLECAO_ITENS, itemId);

export const caminhoDaColecaoDeItens = (salaId: string | null | undefined): string =>
  montarCaminho("caminhoDaColecaoDeItens", COLECAO_SALAS, salaId, SUBCOLECAO_ITENS);

export const caminhoDaColecaoDeItensAntiga = (salaId: string | null | undefined): string =>
  montarCaminho("caminhoDaColecaoDeItensAntiga", COLECAO_SALAS, salaId, SUBCOLECAO_ITENS_ANTIGA);

export const caminhoDoHistorico = (
  salaId: string | null | undefined,
  mesId: string | null | undefined,
): string =>
  montarCaminho("caminhoDoHistorico", COLECAO_SALAS, salaId, SUBCOLECAO_HISTORICO, mesId);

export const caminhoDaColecaoDeHistorico = (
  salaId: string | null | undefined,
): string =>
  montarCaminho(
    "caminhoDaColecaoDeHistorico",
    COLECAO_SALAS,
    salaId,
    SUBCOLECAO_HISTORICO,
  );

export const caminhoDoApelido = (
  salaId: string | null | undefined,
  chaveDoApelido: string | null | undefined,
): string =>
  montarCaminho(
    "caminhoDoApelido",
    COLECAO_SALAS,
    salaId,
    SUBCOLECAO_APELIDOS,
    chaveDoApelido,
  );

export const caminhoDoRegistroDeQr = (
  idDaSala: string | null | undefined,
  chaveDeAcesso: string | null | undefined,
): string =>
  montarCaminho(
    "caminhoDoRegistroDeQr",
    COLECAO_SALAS,
    idDaSala,
    SUBCOLECAO_HISTORICO_DE_QR,
    chaveDeAcesso,
  );

export const caminhoDoMapeamentoDeProduto = (
  chave: string | null | undefined,
): string => montarCaminho("caminhoDoMapeamentoDeProduto", COLECAO_MAPEAMENTOS_DE_PRODUTO, chave);

export const caminhoDoDicionarioSemantico = (
  impressaoDigital: string | null | undefined,
): string =>
  montarCaminho(
    "caminhoDoDicionarioSemantico",
    COLECAO_DICIONARIO_SEMANTICO,
    impressaoDigital,
  );

export const caminhoDaSalaDoPerfil = (
  usuarioId: string | null | undefined,
  salaId: string | null | undefined,
): string =>
  montarCaminho(
    "caminhoDaSalaDoPerfil",
    COLECAO_DE_PERFIS,
    usuarioId,
    SUBCOLECAO_DE_SALAS_DO_PERFIL,
    salaId,
  );
