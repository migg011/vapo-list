// Conjunto menor que PALAVRAS_DE_PARADA: aqui o objetivo é só manter a
// preposição em minúscula na capitalização ("Leite Integral de Chocolate").
export const PALAVRAS_DE_PARADA_DO_NOME_FISCAL: Set<string> = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "com", "para", "sem", "por",
]);
