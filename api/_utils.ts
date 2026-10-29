import type { IncomingMessage, ServerResponse } from "node:http";
import { isIPv4, isIPv6 } from "node:net";

// Fonte da verdade: `src/servicos/nfce/constantes.ts` (`REGEX_DE_HOST_DA_SEFAZ`) —
// a cópia existe porque `api/` não resolve o alias `@/` do Vite; o teste
// `regexDoHostDaSefaz` compara as duas fontes para a divergência não voltar.
// O quantificador é `*` (e não `?`) porque a realidade exige: o portal de
// consulta pública de SP vive em `www.nfce.fazenda.sp.gov.br` — dois rótulos
// da lista eram recusados pela api com o `?` antigo. O allowlist segue
// fechado: só os 7 rótulos repetem, o meio é fixo e a UF é `gov.br` ancorada.
export const SEFAZ_HOST_RE =
  /^(?:(?:www|www4|nfce|sistemas|app|sat|sistemas1)\.)*(?:sefaz|fazenda|dfe|sefa|sefaznet)\.([a-z]{2})\.gov\.br$/i;

function normalizeIp(hostname: string): string | null {
  if (isIPv4(hostname)) return hostname;
  if (isIPv6(hostname)) return hostname;

  let num: number | undefined;
  if (/^0[xX][\da-fA-F]{1,8}$/.test(hostname)) {
    num = parseInt(hostname, 16);
  } else if (/^0[0-7]{1,11}$/.test(hostname)) {
    num = parseInt(hostname, 8);
  } else if (/^(?:[1-9]\d{0,9}|0)$/.test(hostname)) {
    num = parseInt(hostname, 10);
  }
  if (num !== undefined && Number.isSafeInteger(num) && num >= 0 && num <= 0xFFFFFFFF) {
    return [(num >>> 24) & 0xFF, (num >>> 16) & 0xFF, (num >>> 8) & 0xFF, num & 0xFF].join(".");
  }

  const parts = hostname.split(".");
  if (parts.length === 4) {
    const octets = parts.map((s) => {
      if (/^0[xX][\da-fA-F]+$/.test(s)) return parseInt(s, 16);
      if (/^0[0-7]+$/.test(s)) return parseInt(s, 8);
      if (/^\d+$/.test(s)) return parseInt(s, 10);
      return NaN;
    });
    if (octets.every((o) => Number.isFinite(o) && o >= 0 && o <= 255)) {
      return octets.join(".");
    }
  }

  const v4m = /^::ffff:(.+)$/i.exec(hostname);
  if (v4m) {
    const inner = normalizeIp(v4m[1]);
    if (inner && isIPv4(inner)) return `::ffff:${inner}`;
  }

  return null;
}

export function isPrivateIp(hostname: string): boolean {
  if (hostname === "localhost") return true;

  const normalized = normalizeIp(hostname);
  const ip = normalized ?? hostname;

  if (ip.startsWith("127.")) return true;
  if (ip.startsWith("10.")) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("169.254.")) return true;
  if (ip === "0.0.0.0") return true;

  if (ip === "::1" || ip === "::") return true;
  if (/^f[cd][\da-f]{0,3}:/.test(ip)) return true;
  if (/^fe80:/.test(ip)) return true;

  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/.test(ip)) {
    return isPrivateIp(ip.slice(7));
  }

  return false;
}

export function jsonError(
  res: ServerResponse,
  status: number,
  error: string,
  code: string
): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error, code }));
}

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 4096
): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
    if (chunks.reduce((sum, c) => sum + c.length, 0) > maxBytes) {
      throw new Error("body-too-large");
    }
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}
