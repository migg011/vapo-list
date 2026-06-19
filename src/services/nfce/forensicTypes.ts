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
}
