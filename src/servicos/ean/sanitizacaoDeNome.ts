import { PALAVRAS_DE_PARADA_DO_NOME_FISCAL } from "@/constantes/nomesDeProduto";
import { removerEanDoTexto } from "./extracao";

const ACRONYMS = new Set([
  "usb", "hdmi", "nfc", "led", "rgb", "ssd", "nvme", "cpu", "gpu",
  "wifi", "bt", "lcd", "ips", "amoled", "pc",
  "tv", "ar", "dp", "pd", "cd", "dvd", "mp",
]);

const UNIDADES = new Set([
  "kg", "g", "mg", "ml", "l", "lt", "lts",
  "un", "und", "unid",
  "cx", "pct", "pc",
]);

const ABREVIACOES: Record<string, string> = {
  COND: "Condensado",
  SEMIDESN: "Semidesnatado",
  SEMIDES: "Semidesnatado",
  ACUCAR: "Açúcar",
  OLEO: "Óleo",
  PAO: "Pão",
  INTEGR: "Integral",
  INT: "Integral",
};

const SUFIXO_DE_EMBALAGEM = /\b(TP|CX|LT|SH)\s*$/;
const UNIDADE_COM_NUMERO = /(\d+(?:[.,]\d+)?)(ML|L|G|KG|MG|UN|CX|LT|LTS|PCT|PC)\b/g;
const HIFEN = /-/;

// Compilado uma única vez: `expandirAbreviacoes` criava 8 `new RegExp` por
// chamada, e o conversor da NFC-e sanitiza 2 strings por item da nota.
const PADROES_DE_ABREVIATURA: Array<{ padrao: RegExp; completa: string }> = Object.entries(
  ABREVIACOES,
).map(([abreviatura, completa]) => ({
  padrao: new RegExp(`\\b${abreviatura}\\b`, "g"),
  completa,
}));

function expandirAbreviacoes(texto: string): string {
  let resultado = texto;
  for (const { padrao, completa } of PADROES_DE_ABREVIATURA) {
    resultado = resultado.replace(padrao, completa);
  }
  return resultado;
}

function limparEmbalagemEUnidades(texto: string): string {
  let resultado = texto.replace(SUFIXO_DE_EMBALAGEM, "").trim();
  resultado = resultado.replace(UNIDADE_COM_NUMERO, (_casamento, numero, unidade) => `${numero} ${unidade.toLowerCase()}`);
  return resultado;
}

function removerHtml(texto: string): string {
  return texto
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u200B-\u200F]/g, "")
    .replace(/[\u2028-\u202E]/g, "")
    .replace(/[\u2060-\u2064]/g, "")
    .replace(/\uFEFF/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\u00AD/g, "")
    .replace(/[\u2000-\u200A]/g, " ")
    .replace(/\u205F/g, "")
    .replace(/\u3000/g, " ");
}

function temLetras(token: string): boolean {
  return /[a-záàâãéèêíïóôõöúç]/i.test(token);
}

function ehSigla(token: string): boolean {
  return ACRONYMS.has(token.toLowerCase());
}

function ehPalavraDeParada(token: string): boolean {
  return PALAVRAS_DE_PARADA_DO_NOME_FISCAL.has(token.toLowerCase());
}

function ehUnidade(token: string): boolean {
  return UNIDADES.has(token.toLowerCase());
}

function ehNumero(token: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(token);
}

function capitalizarToken(token: string): string {
  if (!token || !temLetras(token)) return token;
  const minusculo = token.toLowerCase();
  if (ehSigla(minusculo)) return token.toUpperCase();
  if (ehUnidade(minusculo)) return minusculo;
  if (HIFEN.test(token)) {
    return token.split("-").map((parte) => capitalizarToken(parte)).join("-");
  }
  if (ehNumero(token)) return token;
  if (/^\d/.test(token)) return token;
  return minusculo.charAt(0).toUpperCase() + minusculo.slice(1);
}

function paraTitulo(texto: string): string {
  const tokens = texto.split(/\s+/).filter(Boolean);
  return tokens
    .map((token, indice) => {
      if (indice > 0 && ehPalavraDeParada(token)) return token.toLowerCase();
      return capitalizarToken(token);
    })
    .join(" ");
}

/**
 * Sanitiza um nome bruto de produto vindo da nota fiscal.
 *
 * Remove o código EAN do início, limpa marcações, expande abreviaturas
 * conhecidas e devolve o nome em formato de título.
 */
export function sanitizarNomeDeProduto(nomeBruto: string): string {
  if (!nomeBruto || typeof nomeBruto !== "string") return "";

  let texto = removerHtml(nomeBruto)
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();

  if (texto.length === 0) return "";

  texto = removerEanDoTexto(texto);

  texto = texto.toUpperCase();

  texto = expandirAbreviacoes(texto);

  texto = limparEmbalagemEUnidades(texto);

  texto = paraTitulo(texto);

  return texto;
}
