import { SchemaType } from "@google/generative-ai";
import type { Schema } from "@google/generative-ai";

/**
 * Contrato de SAÍDA do Gemini.
 *
 * Os nomes dos campos abaixo são o wire contract JSON com a Function
 * `api/enrich-item.ts` (schema + lista `required`) — por isso precisam mudar
 * em conjunto com ela. Traduzidos para PT-BR na fase 4.
 *
 * ATENÇÃO: estes nomes NÃO são os campos persistidos no dicionário. A tradução
 * de volta para a forma persistida (`canonicalFingerprint`, `displayName`,
 * `categoryId`, ...) acontece na fronteira, em `aplicarResultadoDoGemini`.
 */
export interface ResultadoDeEnriquecimentoDoGemini {
  fingerprintCanonico: string;
  nomeDeExibicao: string;
  idCategoria: string;
  rotuloCategoria: string;
  confianca: number;
  justificativa: string;
}

export function criarSchemaDaRespostaDeEnriquecimento(): Schema {
  return {
    type: SchemaType.ARRAY,
    items: {
      type: SchemaType.OBJECT,
      properties: {
        fingerprintCanonico: {
          type: SchemaType.STRING,
          description: "O fingerprint determinístico exato do produto",
        },
        nomeDeExibicao: {
          type: SchemaType.STRING,
          description: "Nome de exibição legível do produto",
        },
        idCategoria: {
          type: SchemaType.STRING,
          description: "Identificador da categoria vinda do catálogo",
        },
        rotuloCategoria: {
          type: SchemaType.STRING,
          description: "Rótulo legível da categoria",
        },
        confianca: {
          type: SchemaType.NUMBER,
          description: "Pontuação de confiança entre 0 e 1",
        },
        justificativa: {
          type: SchemaType.STRING,
          description: "Justificativa breve para a classificação",
        },
      },
      required: [
        "fingerprintCanonico",
        "nomeDeExibicao",
        "idCategoria",
        "rotuloCategoria",
        "confianca",
      ],
    },
  };
}

export const INSTRUCAO_DO_SISTEMA =
  "Você é um resolvedor estrito de tokens. Sua saída deve conter única e exclusivamente o objeto JSON estipulado no schema, sem espaços desnecessários, sem markdown, sem comentários, sem explicações e sem qualquer texto fora do array de resultados.";

export function montarCatalogoDeCategorias(categorias: Record<string, string>): string {
  return Object.entries(categorias)
    .map(([id, rotulo]) => `${id}:${rotulo}`)
    .join("|");
}

export function estimarContagemDeTokens(texto: string): number {
  return Math.ceil(texto.length / 4);
}

export function montarPromptDeEnriquecimento(
  itens: Array<{ fingerprint: string; nomeBruto: string }>,
  catalogoDeCategorias: string
): string {
  // As chaves `fingerprint`/`nomeBruto` do JSON são conteúdo do prompt enviado ao
  // modelo — contrato de comportamento, não identificador. Não traduzir.
  const itensJson = JSON.stringify(
    itens.map((item) => ({ fingerprint: item.fingerprint, rawName: item.nomeBruto }))
  );
  return `Categorias: ${catalogoDeCategorias}\nItens: ${itensJson}`;
}
