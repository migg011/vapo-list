// Interfaces TypeScript globais do aplicativo de lista de compras

export interface Item {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: StatusDoItem;
  createdAt: number;
  /** Preço unitário em BRL. Opcional — pode ser null/undefined se o usuário não informou. */
  price?: number;
  /** Preço total (quantidade × preço unitário corrigido). Fonte única da verdade monetária.
   *  Quando presente, substitui qualquer cálculo de subtotal derivado de price × qty. */
  totalPrice?: number;
  /** Versão semântica do item. Incrementada a cada mutação financeira ou manual.
   *  Usada pelo runtime semântico para detectar respostas async obsoletas:
   *  se semanticVersion do item atual > semanticContext.semanticVersion, descartar enrichment. */
  semanticVersion?: number;
  /** Época de edição manual (trava de época contra respostas assíncronas).
   *  Incrementada em TODA mutação manual (nome, preço, quantidade, status,
   *  categoria). O writeback descarta respostas cuja época capturada
   *  no agendamento seja menor que a época atual do item — edições manuais
   *  síncronas SEMPRE prevalecem sobre previsões assíncronas tardias. */
  editVersion?: number;
  /** Versão de autoridade monotônica. Incrementada em TODA mutação persistente.
   *  Usada para detectar regressão temporal: snapshots fromCache, replays offline,
   *  mutations concorrentes entre tabs e hydration async com versão defasada.
   *  Nenhum patch com authorityVersion <= current.authorityVersion pode ser aplicado. */
  authorityVersion?: number;
  /** Identificador único da tab/processo que originou a última mutação.
   *  Usado para debug de concorrência distribuída. */
  originId?: string;
  /** Timestamp da última atualização (server-side), em ms epoch.
   *  Invariante de estado: o React consome APENAS number — Timestamps,
   *  Date e POJOs do Firestore são normalizados na ingestão (utils/date). */
  updatedAt?: number;

  /** Fingerprint canônico — vincula o item à entrada no dicionário semântico. */
  canonicalFingerprint?: string;
  /** Nome canônico (resolvido pelo pipeline semântico). */
  canonicalName?: string;
  /** Nome de exibição (resolvido pelo pipeline semântico). */
  displayName?: string;
  /** Score de confiança do enrichment semântico (0-1). */
  /** Rótulo da categoria (gravado pelo pipeline semântico). */
  categoryLabel?: string;
  confidence?: number;
  /** Fonte do enrichment: heuristic, ai, fallback, manual. */
  source?: string;
  /** Se o enrichment foi revisado por humano. */
  reviewed?: boolean;
  /** Versão do normalizador que produziu o enrichment. */
  normalizerVersion?: string;
}

export interface Categoria {
  id: string;
  name: string;
  color: string;
}

export type StatusDoItem = 'pending' | 'bought' | 'skip';

export interface EstatisticasDaLista {
  pending: number;
  bought: number;
  skip: number;
  total: number;
  progress: number;
  /** Soma de price*qty apenas dos itens com status='bought'. */
  spent: number;
  /** Soma de price*qty de todos os itens (pending + bought, ignora skip). */
  projected: number;
}

/** Resultado da operação de adicionar item — discriminated union via `kind`. */
export type ResultadoDaAdicao =
  | { kind: 'error'; error: string }
  | { kind: 'merged'; item: Item; categoryId: string }
  | {
      kind: 'added';
      item: Item;
      categoryId: string;
      autoDetected: boolean;
      fromUserPref: boolean;
    };

/** Situação de um item submetido à importação em lote. */
export type SituacaoDeItemNoLote = 'importado' | 'mesclado' | 'recusado';

/** Resumo financeiro por categoria. */
export interface RelatorioDeCategoria {
  categoryId: string;
  categoryName: string;
  color: string;
  itemCount: number;
  spent: number;
  projected: number;
}

/** Item congelado dentro de um snapshot histórico. */
export interface ItemDoHistorico {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: StatusDoItem;
  price?: number;
  totalPrice?: number;
}

export type CorrespondenciasDaCompra = Record<string, string>;

export interface NotaFiscalDoHistorico {
  chaveDeAcesso: string;
  quantidadeDeItens: number;
  total: number;
  /** Nome do emitente lido do HTML da SEFAZ (quando o portal o mostra). */
  nomeDaLoja?: string;
  /** Data de emissão no formato `AAAA-MM-DD` lida do HTML da SEFAZ. */
  dataDeEmissao?: string;
  /** CNPJ derivado da chave (14 posições, aceita o CNPJ alfanumérico). */
  cnpj?: string;
  /** Sigla da UF derivada do código IBGE que abre a chave. */
  uf?: string;
  /** Itens fiscais desta nota (nome da nota, qty, preço). Notas antigas não têm. */
  itens?: ItemDoHistorico[];
  listaUtilizada?: ItemDoHistorico[];
  correspondencias?: CorrespondenciasDaCompra;
}

/** Registro histórico de um mês finalizado. */
export interface RegistroDoHistorico {
  /** Chave no formato YYYY-MM (ex: "2026-04"). */
  id: string;
  /** Nome amigável do mês (ex: "abril de 2026"). */
  monthName: string;
  /** Timestamp de quando foi finalizado. */
  finalizedAt: number;
  totalSpent: number;
  totalProjected: number;
  itemsCount: number;
  /** Itens individuais congelados no momento do fechamento. */
  items: ItemDoHistorico[];
  listaUtilizada?: ItemDoHistorico[];
  notasFiscais?: NotaFiscalDoHistorico[];
  /** Mapa categoryId -> total gasto/estimado na categoria naquele mês. */
  categoryTotals: Record<
    string,
    { name: string; color: string; spent: number; projected: number }
  >;
  /** Atalho: categoria onde mais gastou (top 1). */
  topCategoryId?: string;
  topCategoryName?: string;
  /** Metadados de exportação (preparado para persistência futura de PDFs). */
  exports?: Array<{ exportedAt: number; exportedBy?: string; fileName?: string }>;
}

/**
 * Payload estruturado de mutação para Firestore.
 * Substitui Record<string, unknown> em toda a cadeia escreverNoFirestore/reconciliador.
 */
export interface PayloadDeEscrita {
  /** Identificador do item (usado em setDoc). */
  id?: string;
  qty?: number;
  price?: number | null;
  totalPrice?: number | null;
  authorityVersion?: number;
  originId?: string;
  status?: string;
  updatedAt?: unknown;
  createdAt?: unknown;
  /** String original do SEFAZ (não sanitizada), preservada para contexto do dicionário semântico. */
  rawName?: string;
  /** Campos semânticos permitidos no enrichment */
  canonicalFingerprint?: string;
  canonicalName?: string;
  displayName?: string;
  categoryId?: string;
  categoryLabel?: string;
  confidence?: { level: string; score: number };
  source?: string;
  reviewed?: boolean;
  normalizerVersion?: string;
  semanticVersion?: number;
  /** Flexibilidade controlada para casos de uso específicos */
  [key: string]: unknown;
}

/** Resumo anual agregado a partir do histórico. */
export interface ResumoDoAno {
  year: number;
  totalSpent: number;
  totalProjected: number;
  monthCount: number;
  /** Top 3 categorias do ano (por spent desc). */
  topCategories: Array<{ categoryId: string; name: string; color: string; spent: number }>;
  /** Mês com maior totalSpent do ano. */
  peakMonth?: { id: string; monthName: string; totalSpent: number };
}
