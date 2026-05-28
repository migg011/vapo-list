import { SchemaType } from "@google/generative-ai";
import type { Schema } from "@google/generative-ai";

export interface GeminiEnrichmentResult {
  canonicalFingerprint: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  confidence: number;
  reasoning: string;
}

export function createEnrichmentResponseSchema(): Schema {
  return {
    type: SchemaType.ARRAY,
    items: {
      type: SchemaType.OBJECT,
      properties: {
        canonicalFingerprint: {
          type: SchemaType.STRING,
          description: "The exact deterministic fingerprint of the product",
        },
        displayName: {
          type: SchemaType.STRING,
          description: "Human-readable display name for the product",
        },
        categoryId: {
          type: SchemaType.STRING,
          description: "Category ID from the catalog",
        },
        categoryLabel: {
          type: SchemaType.STRING,
          description: "Human-readable category label",
        },
        confidence: {
          type: SchemaType.NUMBER,
          description: "Confidence score between 0 and 1",
        },
        reasoning: {
          type: SchemaType.STRING,
          description: "Brief reasoning for the classification",
        },
      },
      required: [
        "canonicalFingerprint",
        "displayName",
        "categoryId",
        "categoryLabel",
        "confidence",
      ],
    },
  };
}

export const SYSTEM_INSTRUCTION =
  "Você é um resolvedor estrito de tokens. Sua saída deve conter única e exclusivamente o objeto JSON estipulado no schema, sem espaços desnecessários, sem markdown, sem comentários, sem explicações e sem qualquer texto fora do array de resultados.";

export function buildCategoryCatalog(categories: Record<string, string>): string {
  return Object.entries(categories)
    .map(([id, label]) => `${id}:${label}`)
    .join("|");
}

export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}

export function buildEnrichmentPrompt(
  items: Array<{ fingerprint: string; rawName: string }>,
  categoryCatalog: string
): string {
  const itemsJson = JSON.stringify(
    items.map((i) => ({ fingerprint: i.fingerprint, rawName: i.rawName }))
  );
  return `Categorias: ${categoryCatalog}\nItens: ${itemsJson}`;
}
