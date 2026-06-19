/**
 * Forensic Normalization Pipeline
 *
 * Pipeline de normalização forense que combina:
 * 1. Parser determinístico (fallback offline)
 * 2. Cache de normalização (evita chamadas API)
 * 3. Gemini forense (quando disponível)
 * 4. Cálculo de confiança determinística derivado dos flags
 *
 * Princípio fundamental: NUNCA autoavaliar. A confiança é calculada
 * a partir de sinalizadores binários factuais, não de julgamento subjetivo.
 */

import type {
  ForensicNormalizationResult,
  ForensicAuditReport,
  ForensicAuditFlags,
  UnitMeasure,
  TransformationLevel,
  MarketCategory,
} from "./forensicTypes";
import { VOLATILITY_THRESHOLD } from "./forensicTypes";
import { lookupNormalized, cacheNormalization } from "./normalizationCache";
import { normalizeNFCeName, dedupeKeyNFCe } from "./normalizeNFCeName";
import { categorizeBulk } from "@/services/categorization/categorizer";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { generateFingerprintString } from "@/services/semantic/fingerprint";

/* ──────────────────── Constants ──────────────────── */

const UNIT_RE =
  /(\d+(?:[.,]\d+)?)\s*(ml|lt|lts|l|kg|g|mg|un|und|unid|cx|pct|pç|duz|par|rolo|sc|tb|amp|frasco|lata|garrafa|bandeja)\b/i;

const COMPOUND_MULT_RE =
  /(\d+)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*(ml|lt|lts|l|kg|g|mg|un|und|unid|cx|pct|pç|duz|par|rolo|sc|tb|amp|frasco|lata|garrafa|bandeja)\b/i;

const EAN_RE = /^\d{8,14}$/;
const NUMERIC_ONLY = /^\d+(?:[.,]\d+)?$/;

const UNIT_MAP: Record<string, UnitMeasure> = {
  ml: "ml", lt: "L", lts: "L", l: "L",
  kg: "kg", g: "g", mg: "mg",
  un: "un", und: "un", unid: "un",
  cx: "cx", pct: "pct", pç: "pç",
  duz: "duz", par: "par", rolo: "rolo",
  sc: "sc", tb: "tb", amp: "amp",
  frasco: "frasco", lata: "lata",
  garrafa: "garrafa", bandeja: "bandeja",
};

const BRAND_AMBIGUOUS_RE = /^(S\/A|LTDA|ME|EIRELI|SA|SPA|INC|CORP)$/i;

const DIMENSIONAL_ANOMALIES: Record<string, { max: number }> = {
  un: { max: 200 },
  kg: { max: 50 },
  g: { max: 50000 },
  L: { max: 50 },
  ml: { max: 50000 },
  cx: { max: 100 },
  pct: { max: 100 },
  pç: { max: 200 },
  duz: { max: 50 },
  par: { max: 100 },
  rolo: { max: 50 },
};

const CATEGORY_LABELS: Record<string, string> = {};
for (const cat of DEFAULT_CATEGORIES) {
  CATEGORY_LABELS[cat.id] = cat.name;
}

/* ──────────────────── Deterministic Parser ──────────────────── */

/**
 * Parser determinístico offline — usado quando Gemini não está disponível.
 * Analisa o nome bruto e gera resultado + auditoria factual sem IA.
 */
export function parseForensicDeterministic(
  rawName: string,
  roomId?: string,
): ForensicNormalizationResult {
  if (!rawName || typeof rawName !== "string") {
    return emptyResult(rawName ?? "");
  }

  // 1. Verificar cache primeiro
  if (roomId) {
    const cached = lookupNormalized(roomId, rawName);
    if (cached) {
      return cachedToResult(rawName, cached);
    }
  }

  const tokens = tokenize(rawName);
  const removedTokens: string[] = [];
  const operations: string[] = [];
  const flags: ForensicAuditFlags = {
    unidadeInferida: false,
    nivelTransformacao: "nenhuma",
    tokensIgnorados: false,
    marcaDeduzida: false,
    anomaliaDimensional: false,
  };

  // 2. Extrair EAN/códigos → tokensRemovidos
  const cleanTokens: string[] = [];
  for (const t of tokens) {
    if (EAN_RE.test(t) || NUMERIC_ONLY.test(t)) {
      removedTokens.push(t);
      operations.push(`Token numérico/código removido: "${t}"`);
    } else {
      cleanTokens.push(t);
    }
  }

  // 3. Extrair multiplicador composto
  let multiplicador = 1;
  const compoundMatch = rawName.match(COMPOUND_MULT_RE);
  if (compoundMatch) {
    multiplicador = parseInt(compoundMatch[1], 10);
    operations.push(`Multiplicador composto extraído: ${multiplicador}x`);
  }

  // 4. Extrair quantidade + unidade
  let quantidade = 1;
  let unidade: UnitMeasure = "un";
  const unitMatch = rawName.match(UNIT_RE);

  if (unitMatch) {
    quantidade = parseBrazilianNumber(unitMatch[1]);
    const unitRaw = unitMatch[2].toLowerCase();
    unidade = UNIT_MAP[unitRaw] ?? "un";

    // Remover quantidade e unidade dos tokens do nome
    const qtyUnitStr = unitMatch[0];
    const idx = cleanTokens.findIndex((t) =>
      qtyUnitStr.toLowerCase().includes(t.toLowerCase()),
    );
    if (idx >= 0) {
      removedTokens.push(cleanTokens[idx]);
      cleanTokens.splice(idx, 1);
    }

    operations.push(
      `Quantidade extraída: ${quantidade} ${unidade}`,
    );
  } else {
    flags.unidadeInferida = true;
    operations.push("Unidade não encontrada no texto — inferida como 'un'");
  }

  // 5. Verificar anomalia dimensional
  if (unidade !== "un" && DIMENSIONAL_ANOMALIES[unidade]) {
    const limit = DIMENSIONAL_ANOMALIES[unidade].max;
    if (quantidade > limit) {
      flags.anomaliaDimensional = true;
      operations.push(
        `Anomalia dimensional: ${quantidade} ${unidade} excede limite de ${limit}`,
      );
    }
  }

  // 6. Verificar marca ambígua
  for (const t of cleanTokens) {
    if (BRAND_AMBIGUOUS_RE.test(t)) {
      flags.marcaDeduzida = true;
      operations.push(`Sigla ambígua potencialmente confundida com marca: "${t}"`);
      break;
    }
  }

  // 7. Normalizar nome canônico
  const nameTokens = cleanTokens.filter(
    (t) => !NUMERIC_ONLY.test(t) && !EAN_RE.test(t),
  );
  let nomeCanonico = normalizeNFCeName(nameTokens.join(" "));

  // 8. Determinar nível de transformação
  const rawClean = rawName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const canonClean = nomeCanonico
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (rawClean === canonClean) {
    flags.nivelTransformacao = "nenhuma";
  } else if (removedTokens.length > 0 || nameTokens.length < tokens.length) {
    flags.nivelTransformacao = "modificacao_baixa";
    operations.push(`${removedTokens.length} tokens removidos do nome`);
  } else {
    flags.nivelTransformacao = "alteracao_drastica";
    operations.push("Nome significativamente alterado em relação ao original");
  }

  // 9. Detectar tokens ignorados (sequências não decifráveis)
  const unknownTokens = tokens.filter(
    (t) =>
      !EAN_RE.test(t) &&
      !NUMERIC_ONLY.test(t) &&
      !cleanTokens.includes(t) &&
      !nameTokens.includes(t) &&
      t.length > 2,
  );
  if (unknownTokens.length > 0) {
    flags.tokensIgnorados = true;
    operations.push(
      `Tokens não decifrados descartados: ${unknownTokens.join(", ")}`,
    );
  }

  // 10. Categoria de mercado
  const categoriaId = categorizeBulk(nomeCanonico);
  const categoriaLabel =
    CATEGORY_LABELS[categoriaId] ?? "outros";

  // 11. Fingerprint
  const fingerprint = generateFingerprintString(nomeCanonico);

  // 12. Calcular confiança determinística
  const confianca = calcularConfiancaFactual(flags);

  // 13. Montar relatório de auditoria
  const auditoria: ForensicAuditReport = {
    flags,
    operacoes: operations,
    tokensRemovidos: removedTokens,
    rawNameOriginal: rawName,
    confiancaFactual: confianca,
  };

  // 14. Persistir no cache (apenas se NÃO for volátil)
  if (roomId && confianca >= VOLATILITY_THRESHOLD) {
    cacheNormalization(
      roomId,
      rawName,
      nomeCanonico,
      categoriaId,
      categoriaLabel,
      fingerprint,
    );
  }

  return {
    nomeCanonico,
    quantidade,
    unidadeMedida: unidade,
    multiplicadorEmbalagem: multiplicador,
    categoriaMercado: categoriaId as MarketCategory,
    auditoria,
    fromCache: false,
    fingerprint,
    isVolatile: confianca < VOLATILITY_THRESHOLD,
  };
}

/* ──────────────────── Confidence Calculation ──────────────────── */

/**
 * Calcula a confiança factual de forma DETERMINÍSTICA a partir dos flags.
 *
 * Fórmula:
 * - Base: 1.0 (confiança máxima)
 * - unidadeInferida: -0.15
 * - nivelTransformacao "modificacao_baixa": -0.05
 * - nivelTransformacao "alteracao_drastica": -0.25
 * - tokensIgnorados: -0.10
 * - marcaDeduzida: -0.10
 * - anomaliaDimensional: -0.15
 * - Mínimo: 0.1 (nunca zero, pois mesmo com muitos flags o nome é parcialmente útil)
 *
 * Esta NÃO é autoavaliação. É score derivado de evidências binárias factuais.
 */
export function calcularConfiancaFactual(flags: ForensicAuditFlags): number {
  let confianca = 1.0;

  if (flags.unidadeInferida) confianca -= 0.15;
  if (flags.nivelTransformacao === "modificacao_baixa") confianca -= 0.05;
  if (flags.nivelTransformacao === "alteracao_drastica") confianca -= 0.25;
  if (flags.tokensIgnorados) confianca -= 0.10;
  if (flags.marcaDeduzida) confianca -= 0.10;
  if (flags.anomaliaDimensional) confianca -= 0.15;

  return Math.max(0.1, Math.round(confianca * 100) / 100);
}

/* ──────────────────── Helpers ──────────────────── */

function tokenize(text: string): string[] {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function parseBrazilianNumber(str: string): number {
  const normalized = str.replace(",", ".");
  const num = parseFloat(normalized);
  return isNaN(num) ? 1 : num;
}

function emptyResult(rawName: string): ForensicNormalizationResult {
  return {
    nomeCanonico: "",
    quantidade: 1,
    unidadeMedida: "un",
    multiplicadorEmbalagem: 1,
    categoriaMercado: "outros",
    auditoria: {
      flags: {
        unidadeInferida: true,
        nivelTransformacao: "nenhuma",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      },
      operacoes: ["Nome vazio ou inválido — resultado vazio retornado"],
      tokensRemovidos: [],
      rawNameOriginal: rawName,
      confiancaFactual: 0.1,
    },
    fromCache: false,
    fingerprint: "",
    isVolatile: true,
  };
}

function cachedToResult(
  rawName: string,
  cached: {
    canonicalName: string;
    categoryId: string;
    categoryLabel: string;
    fingerprint: string;
    hitCount: number;
  },
): ForensicNormalizationResult {
  return {
    nomeCanonico: cached.canonicalName,
    quantidade: 1,
    unidadeMedida: "un",
    multiplicadorEmbalagem: 1,
    categoriaMercado: cached.categoryId as MarketCategory,
    auditoria: {
      flags: {
        unidadeInferida: false,
        nivelTransformacao: "nenhuma",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      },
      operacoes: [
        `Cache hit (hitCount: ${cached.hitCount}) — resultado recuperado do cache`,
      ],
      tokensRemovidos: [],
      rawNameOriginal: rawName,
      confiancaFactual: 0.95,
    },
    fromCache: true,
    fingerprint: cached.fingerprint,
    isVolatile: false,
  };
}
