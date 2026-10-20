/**
 * Listas de palavras compartilhadas pela normalização do nome fiscal do produto.
 *
 * O domínio semântico tem `PALAVRAS_DE_PARADA` (conjunto maior, usado no
 * fingerprint). Aqui mora o conjunto menor, de uso exclusivo na capitalização:
 * manter a preposição em minúscula no título ("Leite Integral de Chocolate").
 */

/** Preposições e conjunções mantidas em minúscula na capitalização do nome. */
export const PALAVRAS_DE_PARADA_DO_NOME_FISCAL: Set<string> = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "com", "para", "sem", "por",
]);
