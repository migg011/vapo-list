/**
 * NFC-e Forensic Normalization Audit Types
 *
 * Schema canónico de extração e auditoria forense de dados fiscais
 * do retalho brasileiro. Projetado para fornecer evidências factuais
 * ao motor de confiança determinística, eliminando autoavaliação subjetiva.
 *
 * Cada item NFC-e é decomposto numa estrutura canónica + relatório
 * de integridade textual com 5 sinalizadores binários de processo.
 */

/* ──────────────────────── Enums & Constants ──────────────────────── */

/**
 * Limite crítico de contaminação do lote.
 * Se QUALQUER item do lote pontuar abaixo deste valor, o lote é
 * sinalizado como contaminado (hasContamination = true).
 */
export const CONTAMINATION_THRESHOLD = 0.80;

/**
 * Limite de volatilidade do item.
 * Itens com confiança >= este valor alimentam o Cache Global.
 * Itens com confiança < este valor são isVolatile = true e ficam
 * isolados no escopo local da compra.
 */
export const VOLATILITY_THRESHOLD = 0.85;

/** Classificação da unidade de medida original extraída da NFC-e. */
export type UnitMeasure =
  | "un"   // unidade
  | "kg"   // quilograma
  | "g"    // grama
  | "mg"   // miligrama
  | "L"    // litro
  | "ml"   // mililitro
  | "m"    // metro
  | "cm"   // centímetro
  | "mm"   // milímetro
  | "cx"   // caixa
  | "pct"  // pacote
  | "pç"   // peça
  | "duz"  // dúzia
  | "par"  // par
  | "rolo" // rolo
  | "sc"   // saco
  | "tb"   // tablete
  | "amp"  // ampola
  | "frasco"
  | "lata"
  | "garrafa"
  | "bandeja"
  | "pct_fechar"
  | "kg_fechar"
  | "desconhecida";

/** Nível de transformação aplicado ao nome bruto para gerar o canónico. */
export type TransformationLevel =
  | "nenhuma"      // nome original preservado integralmente
  | "modificacao_baixa"  // remoção de abreviações óbvias, EAN, ruído
  | "alteracao_drastica"; // reescrita quase total necessária

/** Categoria de mercado derivada do contexto do produto. */
export type MarketCategory =
  | "mercearia"
  | "hortifruti"
  | "carnes"
  | "laticinios"
  | "padaria"
  | "congelados"
  | "bebidas"
  | "higiene"
  | "limpeza"
  | "farmacia"
  | "pet"
  | "bazar"
  | "eletronicos"
  | "vestuario"
  | "outros";

/* ──────────────────────── Audit Flags ──────────────────────── */

/**
 * Relatório de integridade textual — 5 sinalizadores binários de processo.
 * Expõe as fragilidades e decisões probabilísticas tomadas durante
 * a normalização, permitindo que o motor de confiança calcule
 * score de forma determinística sem depender de autoavaliação.
 */
export interface ForensicAuditFlags {
  /**
   * FLAG 1 — Unidade Inferida
   * true se a unidade de medida NÃO estava explicitamente escrita
   * de forma literal e teve de ser deduzida com base no contexto
   * ou na categoria do produto.
   */
  unidadeInferida: boolean;

  /**
   * FLAG 2 — Nível de Transformação
   * Classificação estrita do grau de alteração aplicado ao nome bruto.
   */
  nivelTransformacao: TransformationLevel;

  /**
   * FLAG 3 — Tokens Ignorados
   * true se a string original continha sequências de caracteres,
   * códigos ou palavras que não foram decifrados e foram descartados
   * para gerar o nome canónico.
   */
  tokensIgnorados: boolean;

  /**
   * FLAG 4 — Marca Deduzida
   * true se a marca ou fabricante foi assumida através de siglas
   * altamente ambíguas que poderiam significar outra entidade.
   */
  marcaDeduzida: boolean;

  /**
   * FLAG 5 — Anomalia Dimensional
   * true se a relação entre a quantidade extraída e a unidade
   * de medida parecer fisicamente implícita ou absurda para
   * consumo doméstico padrão.
   */
  anomaliaDimensional: boolean;
}

/* ──────────────────────── Extraction Result ──────────────────────── */

/**
 * Objeto de auditoria factual — reporta operações de adivinhação,
 * truncagem ou suposição executadas sobre o texto bruto.
 * Qualquer desvio da literalidade fiscal fica explicitamente documentado.
 */
export interface ForensicAuditReport {
  /** Sinalizadores binários de processo (5 flags). */
  flags: ForensicAuditFlags;

  /**
   * Descrições factuais das operações realizadas.
   * Cada entrada documenta uma decisão probabilística concreta.
   */
  operacoes: string[];

  /**
   * Tokens originais que foram removidos ou alterados.
   * Permite auditoria reversa: o que o nome bruto continha
   * antes da normalização.
   */
  tokensRemovidos: string[];

  /**
   * Nome bruto original (antes de qualquer transformação).
   */
  rawNameOriginal: string;

  /**
   * Confiança factual na normalização (0 a 1).
   * Calculada com base nos flags: mais flags = menos confiança.
   * NÃO é autoavaliação — é score determinístico derivado dos flags.
   */
  confiancaFactual: number;
}

/**
 * Resultado completo da extração forense de um item NFC-e.
 * Contém tanto a estrutura canónica normalizada quanto o relatório
 * de integridade textual para auditoria.
 */
export interface ForensicNormalizationResult {
  /** Nome canónico simplificado. */
  nomeCanonico: string;

  /** Quantidade da embalagem (número inteiro ou decimal). */
  quantidade: number;

  /** Unidade de medida original extraída. */
  unidadeMedida: UnitMeasure;

  /** Multiplicador de embalagens compostas (ex: "3x500ml" → 3). */
  multiplicadorEmbalagem: number;

  /** Categoria de mercado derivada. */
  categoriaMercado: MarketCategory;

  /** Relatório de integridade textual com 5 flags. */
  auditoria: ForensicAuditReport;

  /** Se o resultado veio do cache (true) ou foi processado agora (false). */
  fromCache: boolean;

  /** Fingerprint canónico para deduplicação. */
  fingerprint: string;

  /**
   * Indicador de volatilidade do item.
   * true se a confiança factual < VOLATILITY_THRESHOLD (0.85).
   * Itens voláteis NÃO alimentam o Cache Global nem o motor estatístico.
   * Persistem apenas no escopo local da compra para revisão manual.
   */
  isVolatile: boolean;
}

/* ──────────────────────── Batch Contamination ──────────────────────── */

/**
 * Metadados factuais de risco no nível do lote (batch) ou da NFC-e pai.
 *
 * Calculado a partir dos filhos individuais após consolidação do lote.
 * NUNCA é autoavaliado — é derivado exclusivamente dos flags binários
 * de cada item individual.
 */
export interface BatchContaminationMetadata {
  /**
   * Menor confiança factual encontrada entre todos os itens do lote.
   * Permite ao frontend e ao motor estatístico avaliar o risco mais
   * crítico sem percorrer todos os itens.
   */
  minConfidenceInBatch: number;

  /**
   * Sinalizador binário de contaminação do lote.
   * true se QUALQUER item individual pontuar abaixo de
   * CONTAMINATION_THRESHOLD (0.80).
   */
  hasContamination: boolean;

  /**
   * Quantidade de itens voláteis no lote.
   * Útil para o frontend exibir "X itens precisam de atenção".
   */
  volatileCount: number;

  /**
   * Quantidade total de itens no lote.
   * Usado para cálculo de proporção e para garantir integridade matemática.
   */
  totalCount: number;

  /**
   * Soma de todas as confianças factuais do lote.
   * Usado para calcular média sem precisar de reduce repetido.
   */
  sumConfidence: number;

  /**
   * Confiança média factual do lote (sumConfidence / totalCount).
   * Mantido como cache para evitar recálculo.
   */
  avgConfidenceInBatch: number;
}

/**
 * Resultado da consolidação de um lote de importação.
 * Contém os itens processados, metadados de contaminação
 * e garantia de integridade matemática.
 */
export interface BatchConsolidationResult {
  /** Itens processados com classificação de volatilidade. */
  items: BatchConsolidatedItem[];

  /** Metadados de contaminação do lote (calculado a partir dos filhos). */
  contamination: BatchContaminationMetadata;
}

/**
 * Item consolidado no lote — extensão do BatchImportItem com
 * classificação de volatilidade e campos de integridade.
 */
export interface BatchConsolidatedItem {
  /** Nome canônico normalizado. */
  canonicalName: string;

  /** Fingerprint canônico. */
  fingerprint: string;

  /** ID único do item. */
  itemId: string;

  /** ID do batch de importação. */
  batchId: string;

  /** Chave de acesso da NFC-e de origem. */
  accessKey: string;

  /** Confiança factual derivada dos flags (0.1 a 1.0). */
  confidence: number;

  /**
   * Classificação de volatilidade.
   * true = item isolado, não alimenta cache global nem motor estatístico.
   * false = item limpo, alimenta cache global permanentemente.
   */
  isVolatile: boolean;

  /** Se o nome veio do cache de normalização. */
  fromCache: boolean;

  /** Relatório de auditoria forense. */
  auditoria: ForensicAuditReport;

  /** ParsedItem original extraído da NFC-e (preservado para rastreabilidade). */
  parsedItem: {
    name: string;
    rawName?: string;
    qty: number;
    categoryId: string;
    price?: number;
    totalPrice?: number;
  };
}
