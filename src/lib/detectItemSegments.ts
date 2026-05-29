import { parseList, PRICE_RE, type ParsedItem } from "./parseSimpleList";

export interface ItemSegment {
  raw: string;
  parsed: ParsedItem;
}

interface SegmentationResult {
  items: ItemSegment[];
  isMulti: boolean;
  confidence: "high" | "medium" | "none";
}

const BRIDGE_WORDS = new Set(["em", "de", "do", "da", "dos", "das", "e", "ou", "para", "por", "com", "sem"]);

const TECHNICAL_UNITS = new Set(["g", "kg", "mg", "ml", "l", "lt", "lts", "%"]);

function findPrices(text: string): Array<{ value: number; index: number; end: number; raw: string }> {
  const results: Array<{ value: number; index: number; end: number; raw: string }> = [];
  let match: RegExpExecArray | null;
  PRICE_RE.lastIndex = 0;
  while ((match = PRICE_RE.exec(text)) !== null) {
    const raw = match[1];
    const normalized = raw.replace(",", ".");
    const value = parseFloat(normalized);
    if (!isNaN(value) && value > 0 && value <= 99999) {
      results.push({ value, index: match.index, end: match.index + match[0].length, raw });
    }
  }
  return results;
}

function isTechnicalContext(tokens: string[], numIndex: number): boolean {
  const token = tokens[numIndex] || "";
  const afterDigit = token.replace(/\d+/, "").trim().toLowerCase();
  if (afterDigit && TECHNICAL_UNITS.has(afterDigit)) return true;
  const nextToken = tokens[numIndex + 1]?.toLowerCase();
  if (nextToken && TECHNICAL_UNITS.has(nextToken)) return true;
  return false;
}

function isBrandNumberContext(tokens: string[], numIndex: number): boolean {
  const nextToken = tokens[numIndex + 1];
  if (!nextToken) return false;
  if (BRIDGE_WORDS.has(nextToken.toLowerCase())) return true;
  if (/[A-ZÀ-Ý]/.test(nextToken[0]) && nextToken.length > 1) return true;
  return false;
}

function segmentByPrices(text: string): string[] {
  const prices = findPrices(text);
  if (prices.length < 2) return [];

  const segments: string[] = [];
  let cursor = 0;

  for (let i = 0; i < prices.length; i++) {
    const price = prices[i];
    const segment = text.slice(cursor, price.end).trim();
    if (segment.length > 0) {
      segments.push(segment);
    }
    cursor = price.end;
  }

  const remainder = text.slice(cursor).trim();
  if (remainder.length > 0) {
    segments.push(remainder);
  }

  return segments;
}

function segmentBySemicolons(text: string): string[] {
  if (!text.includes(";") && !text.includes("|")) return [];
  const delimiter = text.includes(";") ? ";" : "|";
  return text
    .split(delimiter)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function hasRepeatedStructure(segments: string[]): boolean {
  if (segments.length < 2) return false;
  let structuredCount = 0;
  for (const segment of segments) {
    const tokens = segment.split(/\s+/);
    const hasLetter = /[a-záàâãéèêíïóôõöúç]/i.test(segment);
    const hasNumber = /\d/.test(segment);
    if (hasLetter && hasNumber && tokens.length >= 1) {
      structuredCount++;
    }
  }
  return structuredCount >= 2;
}

function validateSegment(s: string): boolean {
  if (s.length < 2) return false;
  if (!/[a-záàâãéèêíïóôõöúç]/i.test(s)) return false;
  return true;
}

export function detectItemSegments(rawText: string): SegmentationResult {
  if (!rawText || typeof rawText !== "string") {
    return { items: [], isMulti: false, confidence: "none" };
  }

  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return { items: [], isMulti: false, confidence: "none" };
  }

  if (!trimmed.includes("\n")) {
    const prices = findPrices(trimmed);

    // SINGLE PRICE = SINGLE ITEM. Always parse it properly.
    if (prices.length === 1) {
      const parsed = parseList(trimmed);
      if (parsed.items.length > 0) {
        return { items: [{ raw: trimmed, parsed: parsed.items[0] }], isMulti: false, confidence: "none" };
      }
      return { items: [], isMulti: false, confidence: "none" };
    }

    if (prices.length >= 2) {
      const segments = segmentByPrices(trimmed);
      const validSegments = segments.filter(validateSegment);

      if (validSegments.length >= 2) {
        const parsedItems: ItemSegment[] = [];
        for (const segment of validSegments) {
          const parsed = parseList(segment);
          if (parsed.items.length > 0) {
            parsedItems.push({ raw: segment, parsed: parsed.items[0] });
          }
        }

        if (parsedItems.length >= 2) {
          return { items: parsedItems, isMulti: true, confidence: "high" };
        }
      }
    }

    const semiSegments = segmentBySemicolons(trimmed);
    if (semiSegments.length >= 2 && hasRepeatedStructure(semiSegments)) {
      const parsedItems: ItemSegment[] = [];
      for (const segment of semiSegments) {
        const parsed = parseList(segment);
        if (parsed.items.length > 0) {
          parsedItems.push({ raw: segment, parsed: parsed.items[0] });
        }
      }

      if (parsedItems.length >= 2) {
        return { items: parsedItems, isMulti: true, confidence: "medium" };
      }
    }

    // Standalone numbers path: only trigger with 3+ numbers and strong repeated structure.
    const tokens = trimmed.split(/\s+/);
    let standaloneNumbers = 0;
    for (let i = 0; i < tokens.length; i++) {
      const match = tokens[i].match(/^(\d+)$/);
      if (!match) continue;
      const num = parseInt(match[1], 10);
      if (num < 1 || num > 999) continue;
      if (isTechnicalContext(tokens, i)) continue;
      if (isBrandNumberContext(tokens, i)) continue;
      standaloneNumbers++;
    }

    if (standaloneNumbers >= 3 && prices.length === 0) {
      let currentSegment = "";
      const segments: string[] = [];

      for (let i = 0; i < tokens.length; i++) {
        const match = tokens[i].match(/^(\d+)$/);
        const isStandaloneNum = match && !isTechnicalContext(tokens, i) && !isBrandNumberContext(tokens, i);

        if (isStandaloneNum && currentSegment.trim().length > 0) {
          segments.push(currentSegment.trim() + " " + tokens[i]);
          currentSegment = "";
        } else {
          if (currentSegment.length > 0) currentSegment += " ";
          currentSegment += tokens[i];
        }
      }

      if (currentSegment.trim().length > 0) {
        if (segments.length > 0) {
          segments[segments.length - 1] += " " + currentSegment.trim();
        } else {
          segments.push(currentSegment.trim());
        }
      }

      if (segments.length >= 2 && hasRepeatedStructure(segments)) {
        const parsedItems: ItemSegment[] = [];
        for (const segment of segments) {
          const parsed = parseList(segment);
          if (parsed.items.length > 0) {
            parsedItems.push({ raw: segment, parsed: parsed.items[0] });
          }
        }

        if (parsedItems.length >= 2) {
          return { items: parsedItems, isMulti: true, confidence: "medium" };
        }
      }
    }

    // Fallback: try parsing as single item even without prices
    const parsed = parseList(trimmed);
    if (parsed.items.length > 0) {
      return { items: [{ raw: trimmed, parsed: parsed.items[0] }], isMulti: false, confidence: "none" };
    }
  }

  const lines = trimmed.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length >= 2) {
    const parsedItems: ItemSegment[] = [];
    for (const line of lines) {
      const parsed = parseList(line);
      if (parsed.items.length > 0) {
        parsedItems.push({ raw: line.trim(), parsed: parsed.items[0] });
      }
    }

    if (parsedItems.length >= 2) {
      return { items: parsedItems, isMulti: true, confidence: "high" };
    }
  }

  return { items: [], isMulti: false, confidence: "none" };
}
