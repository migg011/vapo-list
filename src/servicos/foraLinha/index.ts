export type {
  OperacaoDeEscrita,
  SituacaoDeOperacaoDeEscrita,
  PrioridadeDeOperacaoDeEscrita,
  TipoDeOperacaoDeEscrita,
  EventoDeEscrita,
  ConfiguracaoDaFilaOffline,
  EstadoDaConexao,
  InstantaneoDeMetricasDeEscrita,
  DiagnosticoDeSaudeOffline,
} from './tipos';

export { CONFIGURACAO_PADRAO_OFFLINE } from './tipos';

export {
  registrarEventoDeEscrita,
  obterMetricasDeEscrita,
  obterEventosDeEscritaRecentes,
  limparMetricasDeEscrita,
  descarregarMetricasDeEscrita,
} from './metricas';

export {
  obterEstadoDaConexao,
  firestoreEstaAcessivel,
  aoMudarDeConexao,
  verificarConexao,
} from './conexao';

export {
  executarDiagnosticoDeSaudeOffline,
  obterResumoDeSaudeOffline,
} from './saude';

export {
  funcionalidadeOfflineEstaAtiva,
  definirBandeiraOffline,
  obterTodasAsBandeirasOffline,
  reiniciarBandeirasOffline,
} from './bandeirasDeFuncionalidade';

export {
  salvarEscrita,
  obterEscritasPendentes,
  obterEscritaPorId,
  atualizarSituacaoDaEscrita,
  removerEscrita,
  obterTamanhoDaFila,
  limparTodasAsEscritas,
  obterEstatisticasDaFila,
  obterEscritasPorChaveDeDeduplicacao,
  reprocessarParaPendente,
  contarEscritasMortas,
  removerEscritasMortasMaisAntigasQue,
  tentarNovamenteEscritaMorta,
} from './armazenamento';

export {
  enfileirarEscrita,
  desenfileirarProxima,
  concluirEscrita,
  falharEscrita,
  obterQuantidadeDePendentes,
  obterAtrasoDaProximaTentativa,
  configurarCoordenacaoEntreAbas,
} from './fila';

export {
  iniciarAgendadorDeReproducao,
  pararAgendadorDeReproducao,
  aReproducaoEstaRodando,
} from './reproducao';

export {
  escreverNoFirestore,
} from './escritaNoFirestore';

export {
  marcarIncremento,
  marcarInstante,
  desserializarParaFirestore,
  extrairDeltaDeIncremento,
} from './serializador';

export {
  detectarEReconciliar,
  obterEstadoDeSincronizacao,
  definirEstadoDeSincronizacao,
  limparEstadoDeSincronizacao,
  obterMetricasDeConflito,
} from './reconciliacao';

export {
  difundirEscrita,
  aoReceberDifusao,
  obterIdDaAbaDeDifusao,
} from './difusao';
