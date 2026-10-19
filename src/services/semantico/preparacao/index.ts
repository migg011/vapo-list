export { coletarCandidatosSemanticos, anexarSituacaoSemantica, hidratarTodosOsCandidatos } from './preparacao';
export { deduplicarCandidatos, reiniciarSessaoDeDeduplicacao, obterEstatisticasDeDeduplicacao } from './deduplicacao';
export { agendarHidratacaoSemantica, obterOcorrenciasDeHidratacao, reiniciarEstadoDeHidratacao, hidratacaoEstaPendente, marcarHidratacaoComoPendente, limparMarcacaoDeHidratacaoPendente, reiniciarHidratacoesPendentes } from './hidratacao';
export { candidatoSemanticoEstaSeguro } from './guardas';
export { obterEstadoDoAgendador, reiniciarAgendador } from './lotes';
export type {
  CandidatoSemantico,
  SituacaoSemantica,
  ResultadoDaPreparacao,
  ItemParseadoComSituacao,
  TarefaDeHidratacao,
  LoteDeHidratacao,
  EstadoDoAgendadorDeHidratacao,
} from './tipos';
