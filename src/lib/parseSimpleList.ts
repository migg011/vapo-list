export interface ParsedItem {
  name: string;
  qty: number;
  categoryId: string;
  price?: number;
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  frutas: ["maçã","banana","laranja","uva","morango","abacaxi","pera","melancia","melão","limão","limonada","fruta"],
  verduras: ["tomate","alface","repolho","brócolis","couve-flor","espinafre","rúcula","couve","folha","verdura"],
  raizes: ["cenoura","batata","batata-doce","beterraba","mandioca","inhame","nabo","raiz"],
  proteinas: ["carne","frango","peixe","atum","salmão","peito","filé","costela","picanha","patinho","músculo","lula","camarão","ovos","ovo","proteína"],
  laticinio: ["leite","queijo","iogurte","requeijão","manteiga","creme","nata","butter","dairy"],
  pao: ["pão","baguete","biscoito","bolo","brioche","croissant","massa","trigo","pãozinho"],
  cereais: ["arroz","feijão","milho","aveia","granola","cereal","trigo","pão integral","lentilha"],
  temperos: ["sal","açúcar","azeite","óleo","tempero","alho","cebola","pimenta","canela","baunilha","vinagre","molho","ketchup","mostarda","maionese"],
  bebidas: ["suco","refrigerante","água","café","chá","leite","cerveja","vinho","espumante","chopp","bebida"],
  doces: ["chocolate","doce","pudim","bolo","bolacha","bala","chiclete","caramelo","sorvete","gelado"],
  limpeza: ["detergente","sabão","desinfetante","álcool","cloro","amaciante","lixívia","esponja","pano","limpa","escova","vassoura"],
  higiene: ["shampoo","condicionador","sabonete","pasta de dente","toothpaste","desodorante","perfume","colônia","creme","loção","higiene"],
};

const QUANTITY_WORDS = new Set([
  "rolos", "rolo", "un", "unidade", "unidades",
  "caixas", "caixa", "packs", "pack", "pacotes", "pacote",
  "garrafas", "garrafa", "latas", "lata",
  "dúzias", "dúzia", "duzias", "duzia",
]);

function cleanVisualMarkers(line: string): string {
  return line
    .replace(/\[\s*[xX]?\s*\]/g, "")
    .replace(/[☐☑☒✓✔✅]/g, "")
    .replace(/^\s*[•\-·*]\s+/g, "")
    .replace(/\s+[•\-·*]\s+/g, " ")
    .replace(/[\u{1F300}-\u{1F9FF}]/gu, "")
    .replace(/[.,\-\s*_~]{3,}/g, " ")
    .trim();
}

function sanitizeName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    .replace(/^[\]\s.,\-_*(){}[]+/g, "")
    .replace(/[\]\s.,\-_*(){}[]+$/g, "")
    .trim();
}

function normalizeCurrency(value: string): string {
  const asDotDecimal = parseFloat(value);
  if (!isNaN(asDotDecimal) && value.includes(".")) {
    const parts = value.split(".");
    if (parts.length === 2 && parts[1].length <= 2 && parts[1].length > 0) {
      return value;
    }
  }
  return value.replace(/\./g, "").replace(",", ".");
}

function extractPrice(tokens: string[]): { price: number | undefined; remaining: string[] } {
  const remaining: string[] = [];
  let price: number | undefined;
  let priceIndex = -1;

  for (let i = tokens.length - 1; i >= 0; i--) {
    const raw = tokens[i].replace(/^[Rr]\$\s*/, "").trim();
    const normalized = normalizeCurrency(raw);
    const num = parseFloat(normalized);

    if (!isNaN(num) && normalized.includes(".")) {
      const decimalPart = normalized.split(".")[1];
      if (decimalPart && decimalPart.length <= 2 && num > 0) {
        price = num;
        priceIndex = i;
        break;
      }
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    if (i !== priceIndex) {
      const t = tokens[i].toLowerCase().trim();
      if (!/^r?\$|€|£|usd|eur$/i.test(t)) remaining.push(tokens[i]);
    }
  }

  return { price, remaining };
}

interface QuantityCandidate {
  index: number;
  qty: number;
  score: number;
}

function extractQuantity(tokens: string[]): { qty: number; remaining: string[] } {
  const remaining: string[] = [];
  const candidates: QuantityCandidate[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const match = tokens[i].match(/(\d+)/);
    if (!match) continue;
    const num = parseInt(match[1], 10);
    if (num <= 0 || num > 9999) continue;

    const afterDigit = tokens[i].replace(/\d+/, "").trim().toLowerCase();
    const isPureInt = !afterDigit;
    const isEmbeddedEnd = /\d+$/.test(tokens[i]);
    const hasUnitSuffix = /^[%gmlk]+$/.test(afterDigit);
    const isParens = /^\(\d+\)$/.test(tokens[i]);

    // Check if next token is a quantity word
    const nextIsQtyWord = (i + 1 < tokens.length) && QUANTITY_WORDS.has(tokens[i + 1].toLowerCase());

    if (isPureInt) {
      if (num > 200) continue;
      // Skip if next token is a regular word (not qty word) — "Café 3 Corações"
      if (i + 1 < tokens.length && /[a-záàâãéèêíïóôõöúç]/i.test(tokens[i + 1][0]) && !nextIsQtyWord) continue;
      // "12 rolos" → word signals real qty
      const score = nextIsQtyWord ? 4 : 2;
      candidates.push({ index: i, qty: num, score });
    } else if (isParens) {
      // "(5)" → qty = 5
      if (num > 200) continue;
      candidates.push({ index: i, qty: num, score: 3 });
    } else if (hasUnitSuffix) {
      // "500ml", "2kg", "70%" — product spec, weak qty signal
      candidates.push({ index: i, qty: num, score: 0 });
    } else if (isEmbeddedEnd) {
      // "tomate2" — digit at end of token
      if (num > 200) continue;
      candidates.push({ index: i, qty: num, score: 1 });
    }
  }

  // Pick best candidate: highest score wins, earliest index breaks ties
  let bestQty = 1;
  let bestIndex = -1;
  let bestScore = -1;

  for (const c of candidates) {
    if (c.score > bestScore || (c.score === bestScore && (bestIndex === -1 || c.index < bestIndex))) {
      bestQty = c.qty;
      bestIndex = c.index;
      bestScore = c.score;
    }
  }

  // Build remaining tokens, removing qty and its context word
  const removeIndexes = new Set<number>();
  if (bestIndex >= 0) {
    removeIndexes.add(bestIndex);
    // If qty word triggered the match, also remove the word token
    if (bestScore === 4 && bestIndex + 1 < tokens.length) {
      removeIndexes.add(bestIndex + 1);
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    if (removeIndexes.has(i)) {
      if (i === bestIndex) {
        const cleaned = tokens[i].replace(/\d+/, "").trim().toLowerCase();
        const isUnitOnly = /^[%gmlk]+$/.test(cleaned);
        const isParensOnly = /^\(\)$/.test(cleaned);
        if (isUnitOnly || isParensOnly || !cleaned) continue;
        if (/[a-záàâãéèêíïóôõöúç]/i.test(cleaned)) remaining.push(cleaned);
      }
      continue;
    }
    // Remove parenthesized numbers not selected as qty (annotations, not product names)
    if (/^\(\d+\)$/.test(tokens[i])) continue;
    remaining.push(tokens[i]);
  }

  return { qty: bestQty, remaining };
}

function categorizeItem(name: string): string {
  const normalizedName = name.toLowerCase();
  for (const [categoryId, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      if (normalizedName.includes(keyword.toLowerCase())) return categoryId;
    }
  }
  return "mercearia";
}

function normalizeLine(line: string): string {
  return cleanVisualMarkers(line).trim();
}

export function parseList(textoBruto: string): ParsedItem[] {
  if (!textoBruto || typeof textoBruto !== "string") return [];

  const lines = textoBruto.split("\n");
  const items: ParsedItem[] = [];

  for (const line of lines) {
    const normalized = normalizeLine(line);
    if (normalized.length === 0) continue;
    if (!/[a-záàâãéèêíïóôõöúç0-9]/i.test(normalized)) continue;

    const tokens = normalized.split(/\s+/);

    const { price, remaining: afterPrice } = extractPrice(tokens);
    const { qty, remaining: afterQty } = extractQuantity(afterPrice);

    let cleanedName = afterQty.join(" ").trim();
    cleanedName = sanitizeName(cleanedName);

    if (cleanedName.length === 0 || /^\d+$/.test(cleanedName)) continue;

    const categoryId = categorizeItem(cleanedName);
    const finalName = cleanedName.toLowerCase();

    items.push({ name: finalName, qty, categoryId, price });
  }

  return items;
}

export function getCategoryKeywords(): Record<string, string[]> {
  return JSON.parse(JSON.stringify(CATEGORY_KEYWORDS));
}

export function registerCategoryKeywords(categoryId: string, keywords: string[]): void {
  if (!CATEGORY_KEYWORDS[categoryId]) CATEGORY_KEYWORDS[categoryId] = [];
  CATEGORY_KEYWORDS[categoryId].push(...keywords);
}

export function unregisterCategory(categoryId: string): void {
  delete CATEGORY_KEYWORDS[categoryId];
}
