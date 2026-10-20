/**
 * Padrões de código EAN/GTIN.
 *
 * O projeto não valida o dígito verificador do EAN: trata "EAN" como uma
 * sequência de 8 a 14 dígitos. A validação do dígito verificador é uma
 * decisão de produto (registro na SEFAZ) e fica fora do escopo atual.
 */

/** Código EAN/GTIN isolado: de 8 a 14 dígitos. */
export const PADRAO_DE_EAN = /^\d{8,14}$/;

/** Código EAN no início de um texto, seguido de espaço (para removê-lo). */
export const PADRAO_DE_EAN_NO_INICIO = /^\d{8,14}\s+/;

/** Sequência de dígitos sem nenhum outro caractere (para sanear o EAN). */
export const PADRAO_SOMENTE_DIGITOS = /\D/g;
