/**
 * parseSimpleList.ts
 *
 * Parser de listas de compras em texto bruto (ex: texto copiado do WhatsApp).
 *
 * PROPÓSITO:
 * Transformar texto desestruturado em array de items estruturados para Firestore.
 * Formato de entrada: string com linhas, possivelmente contendo quantidade, símbolos, emojis.
 * Formato de saída: { name: string, qty: number, categoryId: string }[]
 *
 * DESIGN:
 * - Sem dependências externas (React, hooks, APIs, banco de dados)
 * - Síncrono e determinístico
 * - Tolerante a erros e entradas imperfectas
 * - Implementação atual: dicionário + heurística
 * - Preparado para substituição por IA (adapter pattern)
 *
 * ARQUITETURA FUTURA:
 * Esta função é um contrato estável. Futuramente, pode ser substituída por:
 * - parseListAI(textoBruto: string, options?: AIOptions)
 * - parseListHybrid(textoBruto: string, useAI?: boolean)
 * A assinatura função manterá `parseList(text: string): ParsedItem[]`
 * permitindo trocar a implementação sem afetar o restante da aplicação.
 */

// ============================================================================
// TIPOS
// ============================================================================

export interface ParsedItem {
  name: string;
  qty: number;
  categoryId: string;
}

// ============================================================================
// DICIONÁRIO DE CATEGORIAS (Substituível)
// ============================================================================

/**
 * Mapeamento de categoria → palavras-chave.
 * Usado para categorizar items por substring matching.
 *
 * ESTRUTURA:
 * - Chave: ID da categoria (ex: "frutas", "limpeza")
 * - Valor: Lista de palavras-chave para buscar no nome do item
 *
 * REGRA:
 * - Busca é case-insensitive
 * - Busca é por inclusão parcial (includes, não exatidão)
 * - Primeira correspondência ganha
 * - Se nenhuma bater, fallback é "mercearia"
 *
 * EVOLUÇÃO FUTURA:
 * Esta estrutura pode ser substituída por:
 * - Endpoint remoto de categorias
 * - Machine learning model
 * - Dicionário persistente em localStorage com aprendizado
 */
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  // Frutas e vegetais
  frutas: [
    "maçã",
    "banana",
    "laranja",
    "uva",
    "morango",
    "abacaxi",
    "pera",
    "melancia",
    "melão",
    "limão",
    "limonada",
    "fruta",
  ],

  // Verduras
  verduras: [
    "tomate",
    "alface",
    "repolho",
    "brócolis",
    "couve-flor",
    "espinafre",
    "rúcula",
    "couve",
    "folha",
    "verdura",
  ],

  // Raízes e tubérculos
  raizes: [
    "cenoura",
    "batata",
    "batata-doce",
    "beterraba",
    "mandioca",
    "inhame",
    "nabo",
    "raiz",
  ],

  // Proteínas (carne, peixe, frango)
  proteinas: [
    "carne",
    "frango",
    "peixe",
    "atum",
    "salmão",
    "peito",
    "filé",
    "costela",
    "picanha",
    "patinho",
    "músculo",
    "lula",
    "camarão",
    "ovos",
    "ovo",
    "proteína",
  ],

  // Laticínios
  laticinio: [
    "leite",
    "queijo",
    "iogurte",
    "requeijão",
    "manteiga",
    "creme",
    "nata",
    "butter",
    "dairy",
  ],

  // Pão e derivados
  pao: [
    "pão",
    "baguete",
    "biscoito",
    "bolo",
    "brioche",
    "croissant",
    "massa",
    "trigo",
    "pãozinho",
  ],

  // Cereais e grãos
  cereais: [
    "arroz",
    "feijão",
    "milho",
    "aveia",
    "granola",
    "cereal",
    "trigo",
    "pão integral",
    "lentilha",
  ],

  // Açúcar, sal e temperos
  temperos: [
    "sal",
    "açúcar",
    "azeite",
    "óleo",
    "tempero",
    "alho",
    "cebola",
    "pimenta",
    "canela",
    "baunilha",
    "vinagre",
    "molho",
    "ketchup",
    "mostarda",
    "maionese",
  ],

  // Bebidas
  bebidas: [
    "suco",
    "refrigerante",
    "água",
    "café",
    "chá",
    "leite",
    "cerveja",
    "vinho",
    "espumante",
    "chopp",
    "bebida",
  ],

  // Doces e sobremesas
  doces: [
    "chocolate",
    "doce",
    "pudim",
    "bolo",
    "bolacha",
    "bala",
    "chiclete",
    "caramelo",
    "sorvete",
    "gelado",
  ],

  // Higiene e limpeza
  limpeza: [
    "detergente",
    "sabão",
    "desinfetante",
    "álcool",
    "cloro",
    "amaciante",
    "lixívia",
    "esponja",
    "pano",
    "limpa",
    "escova",
    "vassoura",
  ],

  // Produtos de higiene pessoal
  higiene: [
    "shampoo",
    "condicionador",
    "sabonete",
    "pasta de dente",
    "toothpaste",
    "desodorante",
    "perfume",
    "colônia",
    "creme",
    "loção",
    "higiene",
  ],
};

// ============================================================================
// FUNÇÕES AUXILIARES (Internas)
// ============================================================================

/**
 * Remove símbolos visuais comuns de listas (checkboxes, emojis, pontuação de marcação).
 *
 * PADRÕES REMOVIDOS:
 * - [ ], [x], [X] (checkboxes HTML-like)
 * - ☐, ☑, ☒ (Unicode checkboxes)
 * - ✓, ✔, ✅ (checkmarks)
 * - •, -, ·, * (bullet points)
 * - Emojis gerais (intervalo Unicode)
 */
function cleanVisualMarkers(line: string): string {
  return (
    line
      // Remove checkboxes
      .replace(/\[\s*[xX]?\s*\]/g, "")
      // Remove Unicode checkboxes/marks
      .replace(/[☐☑☒✓✔✅]/g, "")
      // Remove bullet points (no início e também espaços após eles)
      .replace(/^\s*[•\-·*]\s+/g, "")
      .replace(/\s+[•\-·*]\s+/g, " ")
      // Remove common emoji ranges (basic cleaning)
      // Intervalo de emojis comuns (não é perfeito, mas bom o suficiente)
      .replace(/[\u{1F300}-\u{1F9FF}]/gu, "")
      .trim()
  );
}

/**
 * Extrai quantidade do final da string.
 *
 * REGRA:
 * - Procura por números no FINAL da string
 * - Pode ter espaço antes do número: "tomate 2" ou "tomate2" ambos são válidos
 * - Unidades após número são IGNORADAS: "2kg" vira qty=2
 * - Se não encontrar número, retorna { qty: 1, cleanedName: name }
 * - Se número é 0 ou negativo, retorna qty: 1 (fallback)
 *
 * RETORNO:
 * - qty: número extraído (ou 1 como padrão)
 * - cleanedName: nome com número removido
 */
function extractQuantity(name: string): { qty: number; cleanedName: string } {
  // Procura por número no final
  const match = name.match(/\s*(\d+)(?:\s*[a-z%]*)?$/i);

  if (match) {
    const qty = parseInt(match[1], 10);
    
    // Valida qty (deve ser > 0)
    if (qty > 0) {
      // Remove o número do nome
      const cleanedName = name.substring(0, match.index).trim();
      return { qty, cleanedName };
    }
  }

  // Se não encontrou número ou qty <= 0, retorna padrão
  return { qty: 1, cleanedName: name };
}

/**
 * Categoriza um item baseado em dicionário de palavras-chave.
 *
 * ALGORITMO:
 * 1. Normaliza nome para lowercase
 * 2. Itera categorias em ordem
 * 3. Para cada categoria, verifica se alguma palavra-chave está incluída no nome
 * 4. Primeira correspondência ganha
 * 5. Se nenhuma bater, retorna "mercearia" (fallback)
 *
 * NOTA:
 * - Busca é por inclusão parcial (substring)
 * - Sensível a ordem do dicionário (primeira match ganha)
 * - Fallback "mercearia" é genérico e seguro
 */
function categorizeItem(name: string): string {
  const normalizedName = name.toLowerCase();

  for (const [categoryId, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      if (normalizedName.includes(keyword.toLowerCase())) {
        return categoryId;
      }
    }
  }

  // Fallback: se não encontrou, coloca em "mercearia"
  return "mercearia";
}

/**
 * Normaliza uma linha individual de texto.
 *
 * ETAPAS:
 * 1. Remove símbolos visuais
 * 2. Remove espaços extras
 * 3. Retorna linha limpa (ou vazia se inválida)
 */
function normalizeLine(line: string): string {
  return cleanVisualMarkers(line).trim();
}

// ============================================================================
// FUNÇÃO PRINCIPAL (Contrato Estável)
// ============================================================================

/**
 * Parse uma lista de compras em texto bruto.
 *
 * ENTRADA:
 * - String multilinha contendo items de compra
 * - Pode incluir: quantidade, símbolos, emojis, linhas vazias, espaços irregulares
 *
 * SAÍDA:
 * - Array de ParsedItem: { name, qty, categoryId }
 *
 * EXEMPLO:
 * ```
 * const text = `
 *   [x] Maçã 2
 *   [ ] Leite
 *   🍊 Laranja - 3
 *   • Detergente
 * `;
 * const items = parseList(text);
 * // Retorna:
 * // [
 * //   { name: "maçã", qty: 2, categoryId: "frutas" },
 * //   { name: "leite", qty: 1, categoryId: "laticinio" },
 * //   { name: "laranja", qty: 3, categoryId: "frutas" },
 * //   { name: "detergente", qty: 1, categoryId: "limpeza" },
 * // ]
 * ```
 *
 * COMPORTAMENTO:
 * - Determinístico: mesma entrada → mesma saída
 * - Tolerante: não lança exceção mesmo com entrada inválida
 * - Simples: sem dependências externas
 * - Preparado para evolução: fácil trocar a implementação
 *
 * CONTRATO PARA IA:
 * Esta função pode ser futuramente substituída por:
 * - parseListAI(text: string, options?: AIOptions): ParsedItem[]
 * Desde que mantenha a mesma assinatura e tipo de retorno,
 * o restante da aplicação não precisa ser alterado.
 */
export function parseList(textoBruto: string): ParsedItem[] {
  // Validação básica
  if (!textoBruto || typeof textoBruto !== "string") {
    return [];
  }

  // Divide por quebras de linha
  const lines = textoBruto.split("\n");

  // Processa cada linha
  const items: ParsedItem[] = [];

  for (const line of lines) {
    // Normaliza linha
    const normalized = normalizeLine(line);

    // Pula linhas vazias
    if (normalized.length === 0) {
      continue;
    }

    // Extrai quantidade
    const { qty, cleanedName } = extractQuantity(normalized);

    // Valida nome (pode ser vazio após limpeza)
    if (cleanedName.length === 0) {
      continue;
    }

    // Categoriza
    const categoryId = categorizeItem(cleanedName);

    // Normaliza nome para lowercase
    const finalName = cleanedName.toLowerCase();

    // Adiciona ao array
    items.push({
      name: finalName,
      qty,
      categoryId,
    });
  }

  return items;
}

// ============================================================================
// EXPORTS PARA FUTURA EXTENSÃO
// ============================================================================

/**
 * Exporta o dicionário de categorias para que possa ser:
 * - Auditado
 * - Estendido programaticamente
 * - Sincronizado com backend
 *
 * Uso (exemplo):
 * ```
 * const keywords = getCategoryKeywords();
 * keywords.frutas.push("kiwi");
 * ```
 */
export function getCategoryKeywords(): Record<string, string[]> {
  // Retorna cópia para evitar mutação externa
  return JSON.parse(JSON.stringify(CATEGORY_KEYWORDS));
}

/**
 * Permite registrar novas categorias ou palavras-chave.
 *
 * Uso (exemplo):
 * ```
 * registerCategoryKeywords("congelados", ["gelo", "frozen", "picolé"]);
 * ```
 *
 * NOTA:
 * - Isso mutará o dicionário interno
 * - Pensado para inicializar categorias dinâmicas
 * - Futuro: poderia vir de uma API ou localStorage
 */
export function registerCategoryKeywords(
  categoryId: string,
  keywords: string[]
): void {
  if (!CATEGORY_KEYWORDS[categoryId]) {
    CATEGORY_KEYWORDS[categoryId] = [];
  }
  CATEGORY_KEYWORDS[categoryId].push(...keywords);
}

/**
 * Remove uma categoria do dicionário.
 *
 * Uso (exemplo):
 * ```
 * unregisterCategory("categoriaNaoUsada");
 * ```
 */
export function unregisterCategory(categoryId: string): void {
  delete CATEGORY_KEYWORDS[categoryId];
}

// ============================================================================
// DOCUMENTAÇÃO FUTURA (IA INTEGRATION)
// ============================================================================

/**
 * ROADMAP PARA INTEGRAÇÃO COM IA:
 *
 * FASE 1 (ATUAL): Dicionário + Heurística
 * - Simples, rápido, sem API
 * - Limitado a palavras-chave pré-definidas
 * - Fallback genérico ("mercearia")
 *
 * FASE 2 (FUTURO): Hybrid (Dicionário + Cache de IA)
 * - Se encontrou no dicionário → retorna (rápido)
 * - Se não encontrou → chama IA (com cache em localStorage)
 * - Melhora progressiva
 *
 * FASE 3 (FUTURO): Full AI
 * - Substitui parseList por parseListAI
 * - Usa Gemini/OpenAI com prompt estruturado
 * - Mais preciso, menos performance
 * - Requer internet + API key
 *
 * PADRÃO DE SUBSTITUIÇÃO:
 * ```typescript
 * // Antes:
 * import { parseList } from '@/lib/parseSimpleList';
 * const items = parseList(text);
 *
 * // Depois (sem alterar call site):
 * import { parseList } from '@/lib/parseAIList';
 * const items = parseList(text); // Mesma interface!
 * ```
 *
 * VALIDAÇÃO DE IA:
 * A resposta de IA SEMPRE precisa ser validada:
 * ```typescript
 * const response = await aiCall(text);
 * const validated = validateParseResponse(response);
 * if (!validated.ok) fallbackToDictionary(text);
 * ```
 *
 * FALLBACK CRÍTICO:
 * Se IA falhar (timeout, erro de API, JSON inválido):
 * - Nunca lançar exceção
 * - Retornar ao parseList (dicionário)
 * - Log para monitoramento
 * - User experience não é afetada
 */
