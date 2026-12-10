/**
 * Formato da chave de acesso da NFC-e — fonte ÚNICA, sem dependências.
 *
 * A Vercel Function (`api/`) e o cliente (`src/`) precisam da MESMA definição,
 * e o bundler da Function não resolve o alias `@/` — mesmo arranjo do
 * `hostDaSefaz.ts`. Layout (44 posições): UF (2 dígitos) + AAMM (4 dígitos) +
 * CNPJ (12 alfanuméricos + 2 verificadores numéricos) + 24 dígitos. Desde
 * julho/2026 o CNPJ pode ter letras maiúsculas nas 12 primeiras posições,
 * então o padrão NÃO pode ser só `\d{44}`.
 */
export const TRECHO_DA_CHAVE_DE_ACESSO = /\d{6}[A-Z0-9]{12}\d{26}/;

export const FORMATO_DA_CHAVE_DE_ACESSO = new RegExp(`^${TRECHO_DA_CHAVE_DE_ACESSO.source}$`);
