/**
 * NFC-e Forensic Normalization Audit Types
 *
 * Schema canónico de extração e auditoria forense de dados fiscais
 * do retalho brasileiro. Projetado para fornecer evidências factuais
 * ao motor de confiança determinística, eliminando autoavaliação subjetiva.
 *
 * Cada item NFC-e é decomposto numa estrutura canónica + relatório
 * de integridade textual com 5 sinalizadores binários de processo.
 *
 * Inclui contratos de identidade associativa (deterministicId) para
 * eliminar cegueira de contexto e bug de desalinhamento de arrays
 * na comunicação com o Gemini 2.0 Flash.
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

/* ──────────────────────── Gemini Associative Contract ──────────────────────── */

/**
 * Item de entrada para o lote do Gemini.
 * Cada rawName é envelopado com um deterministicId único e imutável,
 * eliminando dependência da ordem posicional dos elementos no array.
 */
export interface BatchInputItem {
  /**
   * Identificador único e imutável gerado pelo backend.
   * Formato: "sha256::<hex>" usando SHA-256(accessKey + "::" + rawName + "::" + index).
   * Garante rastreabilidade mesmo se o Gemini reordenar a resposta.
   */
  deterministicId: string;

  /** Nome bruto fiscal extraído da NFC-e. */
  rawName: string;
}

/**
 * Cabeçalho contextual do lote — âncora semântica para o Gemini
 * decifrar abreviações locais, marcas da região e nicho de mercado.
 */
export interface BatchContextHeader {
  /** Nome do estabelecimento (Razão Social ou Nome Fantasia). */
  nome: string;

  /** CNPJ do estabelecimento (opcional, para inferência de nicho). */
  cnpj?: string;

  /**
   * Nicho de mercado estimado pelo backend.
   * Inferido a partir do CNPJ (CNAE principal) ou heurística de nome.
   * Ex: "supermercado", "farmacia", "padaria", "acougue", "pet_shop".
   */
  nichoEstimado?: string;
}

/**
 * Input completo para o construtor de prompt do Gemini.
 * Contém cabeçalho contextual + itens envelopados + categorias.
 */
export interface BatchPromptInput {
  /** Cabeçalho contextual (âncora semântica). */
  estabelecimento: BatchContextHeader;

  /** Itens da nota fiscal com deterministicId. */
  itens: BatchInputItem[];

  /** Categorias de mercado disponíveis (opcional). */
  categoriasDisponiveis?: string[];

  /** Chave de acesso da NFC-e (para geração de deterministicId). */
  accessKey: string;
}

/**
 * Contrato de saída do Gemini — cada item processado.
 * O modelo DEVE replicar o deterministicId exato recebido na entrada,
 * permitindo mapeamento associativo independente da ordem do array.
 */
export interface GeminiOutputItem {
  /** deterministicId copiado exatamente do input — chave de mapeamento. */
  deterministicId: string;

  nomeCanonico: string;
  quantidade: number;
  unidadeMedida: UnitMeasure;
  multiplicadorEmbalagem: number;
  categoriaMercado: MarketCategory;
  auditoria: {
    flags: ForensicAuditFlags;
    operacoes: string[];
    tokensRemovidos: string[];
  };
}

/**
 * Item de falha elegante — usado quando o Gemini não consegue
 * normalizar um item mas precisa mantê-lo no array de saída.
 * A confiança resultante será baixa, isolando o item na quarentena.
 */
export type GeminiFallbackOutputItem = GeminiOutputItem & {
  __fallback: true;
};

/**
 * Resultado da validação de tamanho de lote pós-Gemini.
 */
export interface BatchSizeValidationResult {
  /** true se o número de itens de saída == número de itens de entrada. */
  isValid: boolean;

  /** Número de itens enviados na requisição. */
  sentCount: number;

  /** Número de itens recebidos na resposta. */
  receivedCount: number;

  /**
   * deterministicIds dos itens que estão faltando na resposta.
   * Array vazio se todos os itens foram respondidos.
   */
  missingIds: string[];

  /**
   * deterministicIds dos itens que estão sobrando na resposta
   * (ids que não estavam na entrada original).
   */
  extraIds: string[];
}

/* ──────────────────────── User Correction & Consensus ──────────────────────── */

/**
 * Configuração global para o sistema de consenso.
 */
export interface ConsensusConfig {
  /**
   * Número mínimo de votos independentes para promover
   * uma sugestão ao cache global.
   */
  minimoVotosExigido: number;

  /**
   * Chave do localStorage para persistir a tabela de consenso.
   */
  storageKey: string;

  /**
   * Se true, permite que o próprio usuário que criou a sugestão
   * também possa votar nela (útil para single-user).
   */
  allowSelfVote: boolean;
}

export const DEFAULT_CONSENSUS_CONFIG: ConsensusConfig = {
  minimoVotosExigido: 3,
  storageKey: "vapo_nfce_consensustable",
  allowSelfVote: true,
};

/**
 * Origem da correção aplicada a um item.
 */
export type UserCorrectionOrigin =
  | "user_correction"
  | "user_correction_from_quarantine"
  | "consensus_promotion";

/**
 * Registro de correção manual feita por um usuário.
 * Persistido localmente na nota fiscal, NÃO no cache global.
 */
export interface UserCorrectionEntry {
  /**
   * deterministicId do item corrigido.
   * Permite rastrear exatamente qual item da nota foi alterado.
   */
  deterministicId: string;

  /** Chave de acesso da NFC-e. */
  accessKey: string;

  /** Nome bruto fiscal original. */
  rawNameOriginal: string;

  /** Nome canônico corrigido pelo usuário. */
  nomeCanonicoCorrigido: string;

  /** Categoria de mercado atribuída pelo usuário. */
  categoriaMercado: string;

  /** ID do usuário que fez a correção. */
  corretorId: string;

  /** Timestamp da correção. */
  corrigidoEm: number;

  /** Origem da correção. */
  origin: UserCorrectionOrigin;

  /** Flag de volatilidade (sempre false após correção). */
  isVolatile: false;

  /** Confiança determinística forçada para 1.0. */
  confidence: 1.0;
}

/**
 * Resultado da aplicação de uma correção de usuário.
 */
export interface UserCorrectionResult {
  /** Se a correção foi aplicada com sucesso. */
  success: boolean;

  /** A entry criada. */
  entry: UserCorrectionEntry;

  /** Se o item foi liberado para o motor de recorrência local. */
  liberadoParaRecorrencia: boolean;

  /** Se a consensusTable foi alimentada (sempre true na correção). */
  consensusTableAlimentada: boolean;

  /** Mensagem de erro, se houver. */
  error?: string;
}

/**
 * Sugestão de aprendizado por consenso, acumulada na tabela isolada.
 * Só promovida ao cache global quando atinge o mínimo de votos.
 */
export interface ConsensusSuggestion {
  /**
   * Chave de lookup: normalizeKey(rawNameOriginal).
   * Usada para busca e deduplicação.
   */
  key: string;

  /** Nome bruto fiscal original. */
  rawNameOriginal: string;

  /** Nome canônico sugerido (vindo da correção do usuário). */
  nomeCanonicoSugerido: string;

  /** Categoria de mercado sugerida. */
  categoriaMercado: string;

  /** Fingerprint gerado para o nome canônico sugerido. */
  fingerprint: string;

  /** Array de votos. */
  votos: ConsensusVote[];

  /** Total de votos atuais. */
  totalVotos: number;

  /** Mínimo exigido para promoção. */
  minimoVotosExigido: number;

  /** Se já foi promovida ao cache global. */
  promovida: boolean;

  /** Timestamp da promoção, se houver. */
  promovidaEm: number | null;

  /** Versão de autoridade (incrementa a cada promoção). */
  versaoAutoridade: number;

  /** Timestamp de criação da sugestão. */
  createdAt: number;

  /** Timestamp da última atualização. */
  updatedAt: number;
}

/**
 * Voto individual em uma sugestão de consenso.
 */
export interface ConsensusVote {
  /** ID do usuário que votou. */
  userId: string;

  /** Timestamp do voto. */
  votouEm: number;
}

/**
 * Resultado de uma operação na ConsensusTable.
 */
export interface ConsensusOperationResult {
  success: boolean;
  suggestion: ConsensusSuggestion | null;
  promovida: boolean;
  totalVotosApos: number;
  error?: string;
}

/* ──────────────────────── Financial Shadow & Quarantine Prediction (Fase 2) ──────────────────────── */

/**
 * Item de sombra financeira — representa o valor monetário de um
 * item volátil absorvido sob categoria genérica para manter os
 * gráficos de gastos corretos.
 */
export interface FinancialShadowItem {
  /** Nome bruto fiscal original (rawName). */
  rawName: string;

  /** Valor total do item na NFC-e. */
  totalPrice: number;

  /** Categoria genérica de absorção. */
  categoria: "ajustes_nao_classificados";

  /** Chave de acesso da NFC-e de origem. */
  accessKey: string;

  /** deterministicId do item original. */
  deterministicId: string;

  /** Se o item está na quarentena (isVolatile). */
  isQuarantined: boolean;
}

/**
 * Relatório de sombra financeira de um lote.
 * Consolida todos os itens voláteis sob "ajustes_nao_classificados".
 */
export interface FinancialShadowReport {
  /** Valor total dos itens voláteis no lote. */
  totalShadowValue: number;

  /** Quantidade de itens voláteis absorvidos. */
  volatileCount: number;

  /** Quantidade total de itens no lote. */
  totalCount: number;

  /** Percentual do valor total que é sombra. */
  shadowPercentage: number;

  /** Itens de sombra individuais. */
  items: FinancialShadowItem[];

  /** Chave de acesso da NFC-e. */
  accessKey: string;
}

/**
 * Item recorrente agendado pelo usuário.
 * Input do motor de predição invertida.
 */
export interface RecurringScheduledItem {
  /** Nome canônico do item. */
  nomeCanonico: string;

  /** Valor total esperado (último preço pago). */
  expectedPrice: number;

  /** Categoria do item. */
  categoria: string;

  /** ID do item no sistema. */
  itemId: string;
}

/**
 * Item de lote com preço — usado pelo preditor invertido
 * para comparar voláteis vs recorrentes.
 */
export interface BatchItemWithPrice {
  /** Nome (canônico ou rawName). */
  name: string;

  /** Valor total do item. */
  totalPrice: number;

  /** Se o item é volátil. */
  isVolatile: boolean;

  /** deterministicId. */
  deterministicId: string;

  /** Nome bruto original (se volátil). */
  rawName?: string;

  /** Categoria de mercado (pode ser inferida com baixa confiança). */
  categoria: string;
}

/**
 * Sugestão de reconciliação assistida — gerada quando um
 * item recorrente está ausente mas um volátil coincide em valor.
 */
export interface ReconciliationSuggestion {
  /** deterministicId do item volátil candidato. */
  volatileDeterministicId: string;

  /** rawName do item volátil. */
  volatileRawName: string;

  /** Nome canônico do item recorrente que está ausente. */
  missingRecurringName: string;

  /** ID do item recorrente. */
  recurringItemId: string;

  /** Valor do item volátil. */
  volatilePrice: number;

  /** Valor esperado do recorrente. */
  expectedPrice: number;

  /** Diferença percentual entre os valores. */
  priceDeviationPercent: number;

  /** Score composto multidimensional (substitui confidence). */
  compositeScore: CompositeScore;

  /** Chave de acesso da NFC-e. */
  accessKey: string;

  /** Timestamp da compra. */
  purchaseTimestamp: number;
}

/**
 * Resultado do gatilho de predição invertida.
 */
export interface InvertedPredictionResult {
  /** Sugestões de reconciliação encontradas. */
  suggestions: ReconciliationSuggestion[];

  /** Itens recorrentes que estavam presentes na compra. */
  matchedRecurringCount: number;

  /** Itens recorrentes que estavam ausentes. */
  missingRecurringCount: number;

  /** Total de itens voláteis na quarentena. */
  volatileCount: number;

  /** Chave de acesso processada. */
  accessKey: string;
}

/* ──────────────────────── Composite Score (Fase 2) ──────────────────────── */

/**
 * Score bruto de cada vetor individual.
 * Cada campo é o resultado do vetor JÁ MULTIPLICADO pelo seu peso.
 */
export interface VectorScore {
  /** Vetor Preço (peso 0.4). 0.0 – 0.4. */
  priceScore: number;

  /** Vetor Categoria Semântica (peso 0.4). 0.0 – 0.4. */
  categoryScore: number;

  /** Vetor Afinidade Textual (peso 0.2). 0.0 – 0.2. */
  textualScore: number;
}

/**
 * Score composto agregado.
 * total = priceScore + categoryScore + textualScore.
 */
export interface CompositeScore extends VectorScore {
  /** Soma dos três vetores (0.0 – 1.0). */
  total: number;

  /** true se total >= MINIMUM_RECONCILIATION_SCORE. */
  aboveThreshold: boolean;
}

/**
 * Valor de compatibilidade entre duas categorias.
 */
export type CategoryCompatibilityValue =
  | 0.0 | 0.1 | 0.2 | 0.3 | 0.4 | 0.5 | 0.6 | 0.7 | 0.8 | 0.9 | 1.0;

/**
 * Matriz de compatibilidade entre categorias.
 * Matrix[catA][catB] = valor de compatibilidade.
 */
export type CategoryCompatibilityMatrix = Record<
  string,
  Record<string, CategoryCompatibilityValue>
>;

/* ──────────────────────── Constantes ──────────────────────── */

/**
 * Score mínimo para uma sugestão ser apresentada ao usuário.
 */
export const MINIMUM_RECONCILIATION_SCORE = 0.70;

export const PRICE_VECTOR_WEIGHT = 0.4;
export const CATEGORY_VECTOR_WEIGHT = 0.4;
export const TEXTUAL_VECTOR_WEIGHT = 0.2;
