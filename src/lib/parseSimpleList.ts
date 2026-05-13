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

function cleanVisualMarkers(line: string): string {
  return line
    .replace(/\[\s*[xX]?\s*\]/g, "")
    .replace(/[☐☑☒✓✔✅]/g, "")
    .replace(/^\s*[•\-·*]\s+/g, "")
    .replace(/\s+[•\-·*]\s+/g, " ")
    .replace(/[\u{1F300}-\u{1F9FF}]/gu, "")
    .replace(/[.,\-\s]{3,}/g, " ")  // decorator sequences: "....", "---", "...," etc.
    .trim();
}

function normalizeCurrency(value: string): string {
  // Try parsing as-is first (handles "4.99" with dot decimal)
  const asDotDecimal = parseFloat(value);
  if (!isNaN(asDotDecimal) && value.includes(".")) {
    const parts = value.split(".");
    if (parts.length === 2 && parts[1].length <= 2 && parts[1].length > 0) {
      return value; // Already a valid decimal with dot
    }
  }
  // Otherwise treat comma as decimal, remove dots (thousands)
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
      // Filter out currency symbol tokens
      const t = tokens[i].toLowerCase().trim();
      if (!/^r?\$|€|£|usd|eur$/i.test(t)) remaining.push(tokens[i]);
    }
  }

  return { price, remaining };
}

function extractQuantity(tokens: string[]): { qty: number; remaining: string[] } {
  const remaining: string[] = [];
  let qty = 1;
  let qtyIndex = -1;

  for (let i = 0; i < tokens.length; i++) {
    const match = tokens[i].match(/(\d+)/);
    if (!match) continue;
    const num = parseInt(match[1], 10);
    if (num <= 0 || num > 9999) continue;

    const afterDigit = tokens[i].replace(/\d+/, "").trim().toLowerCase();

    if (!afterDigit) {
      // Pure integer token
      // Large numbers without units are model numbers ("Xbox 360")
      if (num > 200) continue;
      // If next token starts with a letter, number is part of name ("Café 3 Corações", "7 Belo")
      if (i + 1 < tokens.length && /[a-záàâãéèêíïóôõöúç]/i.test(tokens[i + 1][0])) continue;
    } else if (/^[%gmlk]+$/.test(afterDigit)) {
      // Has unit suffix — always a quantity ("1kg", "2L", "1000ml")
    } else {
      // Has non-unit text after digits
      // If digits at END of token, treat as quantity ("tomate2")
      // If digits at START/MID, treat as part of name ("7belo")
      if (!/\d+$/.test(tokens[i])) continue;
      if (num > 200) continue;
    }

    qty = num;
    qtyIndex = i;
    break;
  }

  for (let i = 0; i < tokens.length; i++) {
    if (i === qtyIndex) {
      const cleaned = tokens[i].replace(/\d+/, "").trim().toLowerCase();
      if (!cleaned || /^[%gmlk]+$/.test(cleaned)) continue;
      if (/[a-záàâãéèêíïóôõöúç]/i.test(cleaned)) remaining.push(cleaned);
    } else {
      remaining.push(tokens[i]);
    }
  }

  return { qty, remaining };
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
    // Skip lines without any word letter (pure symbols: "---", "***", etc.)
    if (!/[a-záàâãéèêíïóôõöúç0-9]/i.test(normalized)) continue;

    const tokens = normalized.split(/\s+/);

    const { price, remaining: afterPrice } = extractPrice(tokens);
    const { qty, remaining: afterQty } = extractQuantity(afterPrice);

    // Build name from remaining tokens
    const cleanedName = afterQty.join(" ").trim();
    // Skip lines that resulted in only numbers (garbage input)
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