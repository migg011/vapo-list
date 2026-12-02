/**
 * Constantes da base de preços (E3). Ajustáveis sem tocar no serviço.
 */

/** Mínimo de observações para uma estatística ser considerada robusta. */
export const MIN_OBS_PARA_ESTATISTICA = 3;

/** Janela padrão, em dias, das observações consideradas. */
export const JANELA_PADRAO_DIAS = 90;

/** TTL do cache de leitura das estatísticas. */
export const TTL_DO_CACHE_DE_PRECOS_MS = 24 * 60 * 60 * 1000;
