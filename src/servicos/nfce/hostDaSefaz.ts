/**
 * Allowlist do host da SEFAZ — fonte ÚNICA das duas pontas.
 *
 * Vive em um módulo sem nenhuma dependência (nem alias `@/`) porque a Vercel
 * Function (`api/_utils.ts`) importa este arquivo por caminho relativo: o
 * bundler da Function não resolve o alias do Vite. Antes a regex existia
 * copiada nos dois lados e as cópias divergiram (fase 5) — recusando o portal
 * real de SP.
 *
 * O allowlist é fechado: só os 7 rótulos de prefixo repetem, o meio é fixo
 * (`sefaz|fazenda|dfe|sefa|sefaznet`) e a UF termina ancorada em `.gov.br`.
 */
export const REGEX_DE_HOST_DA_SEFAZ =
  /^(?:(?:www|www4|nfce|sistemas|app|sat|sistemas1)\.)*(?:sefaz|fazenda|dfe|sefa|sefaznet)\.([a-z]{2})\.gov\.br$/i;
