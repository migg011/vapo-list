export const PRECO_MAXIMO = 9999.99;
export const QUANTIDADE_MAXIMA = 999;
// Passo dos botões +/− em itens com quantidade fracionária (kg da NFC-e).
export const PASSO_DE_QUANTIDADE_FRACIONARIA = 0.25;

/**
 * Campos que só existem como estado derivado da estimativa (E4).
 *
 * Nunca pertencem ao documento do item: a autoridade financeira é do usuário
 * (AGENTS.md §9). A lista existe para a rede de segurança remover a sobra caso
 * algum payload hostil tente carregá-la para o Firestore.
 */
export const CAMPOS_DE_ESTIMATIVA = [
  "estimativa",
  "estimativas",
  "precoEstimado",
  "precoMediano",
  "totalEstimado",
  "degradacao",
  "escopoUsado",
  "contagemEstimativa",
  "dataMaisRecenteEstimativa",
  "rotuloHonestidade",
] as const;
