import { PALAVRAS_DE_PARADA_DO_NOME_FISCAL } from "@/constantes/nomesDeProduto";
import { removerEanDoInicio } from "@/servicos/ean/extracao";
import { construirClasseDeExclusao } from "@/utilitarios/classeDeExclusao";
import { expandirAbreviacaoFiscal } from "./expandirAbreviacaoFiscal";

const SIGLAS = new Set([
  "usb", "hdmi", "nfc", "led", "rgb", "ssd", "nvme", "cpu", "gpu",
  "wifi", "bt", "lcd", "ips", "amoled", "pc", "cx", "un", "kg", "lt",
  "tv", "ar", "dp", "pd", "cd", "dvd", "mp", "AM", "PM",
]);

const MAPA_DE_UNIDADES: Record<string, string> = {
  ml: "ml", lt: "L", lts: "L", l: "L",
  kg: "kg", g: "g", mg: "mg",
  un: "un", und: "un", unid: "un",
  cm: "cm", mm: "mm", m: "m", pc: "pc",
  cx: "cx", pct: "pct", pç: "pç",
};

const PADRAO_DE_NUMERO_E_UNIDADE = /^(\d+(?:[.,]\d+)?)\s*(ml|lt|lts|l|kg|g|mg|un|und|unid|cm|mm|m|pc|cx|pct|pç)\b$/i;
const PADRAO_DE_HIFEN = /-/;
const PADRAO_DE_LETRA = /[a-záàâãéèêíïóôõöúç]/i;

// Regex única sobre pontos de código (faixas + bandeira `u`): a varredura
// por caractere com `.some` rodava por token de TODA a NFC-e. As faixas
// são exatamente as mesmas de antes (invisíveis + emoji viram espaço);
// `\t` fica fora da classe e é tratado pela regra final.
const FAIXAS_DE_CARACTERES_DE_RUIDO: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x0008], [0x000b, 0x000b], [0x000c, 0x000c], [0x000e, 0x001f],
  [0x007f, 0x007f], [0x00a0, 0x00a0], [0x00ad, 0x00ad],
  [0x2000, 0x200a], [0x200b, 0x200f], [0x2028, 0x202f],
  [0x205f, 0x205f], [0x2060, 0x2064], [0x3000, 0x3000], [0xfeff, 0xfeff],
  [0x2600, 0x26ff], [0x2700, 0x27bf], [0xfe00, 0xfe0f],
  [0x1f000, 0x1f02f], [0x1f0a0, 0x1f0ff], [0x1f100, 0x1f64f],
  [0x1f300, 0x1f9ff], [0x1f680, 0x1f6ff], [0x1fa00, 0x1faff],
];

const PADRAO_DE_CARACTERES_DE_RUIDO = construirClasseDeExclusao(
  FAIXAS_DE_CARACTERES_DE_RUIDO,
  "gu",
);

function removerRuido(texto: string): string {
  const resultado = texto
    .replace(/<[^>]*>/g, " ")
    .normalize("NFC")
    .replace(PADRAO_DE_CARACTERES_DE_RUIDO, " ");
  return resultado.replace(/\t+/g, " ");
}

function ehSigla(token: string): boolean {
  return SIGLAS.has(token.toLowerCase());
}

function ehPalavraDeParada(token: string): boolean {
  return PALAVRAS_DE_PARADA_DO_NOME_FISCAL.has(token.toLowerCase());
}

function ehTokenNumerico(token: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(token);
}

function ehTokenDeNumeroEUnidade(token: string): boolean {
  return PADRAO_DE_NUMERO_E_UNIDADE.test(token.toLowerCase());
}

function normalizarNumeroEUnidade(original: string): string {
  const casamento = original.toLowerCase().match(PADRAO_DE_NUMERO_E_UNIDADE);
  if (!casamento) return original;
  const numero = casamento[1];
  const chaveDaUnidade = casamento[2].toLowerCase();
  const unidadeCanonica = MAPA_DE_UNIDADES[chaveDaUnidade] ?? casamento[2];
  return numero + unidadeCanonica;
}

function temLetras(token: string): boolean {
  return PADRAO_DE_LETRA.test(token);
}

function capitalizarToken(original: string): string {
  if (!original) return original;
  const minusculo = original.toLowerCase();
  if (!temLetras(original)) return original;
  if (ehTokenNumerico(minusculo)) return original;
  if (ehSigla(minusculo)) return original.toUpperCase();
  if (PADRAO_DE_HIFEN.test(original)) {
    return original
      .split("-")
      .map((parte) => capitalizarToken(parte))
      .join("-");
  }
  if (ehTokenDeNumeroEUnidade(original)) return normalizarNumeroEUnidade(original);
  if (/^\d/.test(original)) return original;
  return minusculo.charAt(0).toUpperCase() + minusculo.slice(1);
}

export function normalizarNomeDaNfce(nomeBruto: string): string {
  if (!nomeBruto || typeof nomeBruto !== "string") return "";

  let texto = removerRuido(nomeBruto);
  texto = texto.replace(/\s+/g, " ").trim();
  if (texto.length === 0) return "";

  const tokens = texto.split(" ");
  const limpos = removerEanDoInicio(tokens);

  const resultado: string[] = [];
  for (let indice = 0; indice < limpos.length; indice++) {
    const token = limpos[indice];
    if (token.length === 0) continue;

    if (ehPalavraDeParada(token)) {
      resultado.push(indice === 0 ? capitalizarToken(token) : token.toLowerCase());
    } else {
      resultado.push(capitalizarToken(token));
    }
  }

  return resultado.join(" ");
}

export function chaveDeDeduplicacaoDaNfce(nome: string): string {
  return nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export function formatarNomeFiscalParaLista(nomeBruto: string): string {
  const nome = removerRuido(nomeBruto)
    .replace(/\bREF(?:ER[ÊE]NCIA)?\.?\s*[:#]\s*(?=[\p{L}\d-]*\d)[\p{L}\d-]+/giu, " ")
    .replace(/\b(?:EAN|GTIN|SKU|C[ÓO]D(?:IGO)?(?:\s+DE\s+BARRAS)?)\.?\s*[:#-]?\s*(?=[\p{L}\d-]*\d)[\p{L}\d-]+/giu, " ")
    .replace(/\b\d{5,}(?:[ -]\d{3}(?=\s*$))?\b(?![.,]\d|\s*(?:kg|mg|gr|g|ml|lts?|l|cm|mm|m|unid|und|un|a|v)\b)/giu, " ")
    .replace(/^\s*\d[\p{L}\d-]{7,}(?=\s+\p{L})/gu, " ")
    .replace(/\b(?:L|LV)(\d+)P(?:G)?(\d+)\b/gi, "Leve $1 Pague $2")
    .replace(/\b(\d+)\s*[x×]\s*(?=\d)/gi, "$1 × ")
    .replace(/\bPT(?=\d+\s*L\b)/gi, "Pt ")
    .replace(/\b(\d+(?:[.,]\d+)?)\s*(kg|mg|gr|g|ml|lts?|l|cm|mm|m|unid|und|un|a|v)\b/gi, (_, numero: string, unidade: string) => {
      const unidadeMinuscula = unidade.toLowerCase();
      return `${numero} ${UNIDADES_FISCAIS_ALTERNATIVAS[unidadeMinuscula] ?? unidadeMinuscula}`;
    })
    .replace(/^\s*ESC\.?\s+DENT\b\.?/i, "Escova Dental")
    .replace(/^\s*DETERG\.?\s+LIQ\b\.?/i, "Detergente Líquido")
    .replace(/^\s*ENERG\b\.?/i, "Energético")
    .replace(/^\s*HAMB\b\.?/i, "Hambúrger")
    .replace(/\bBISC\b\.?/gi, "Biscoito")
    .replace(/\bREC(?:H)?\b\.?/gi, "Recheado")
    .replace(/[:/]/g, " ")
    .replace(/\.(?=\s|$)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|[^\p{L}\d])(\p{L}+)/gu, (trecho, separador: string, palavra: string, indice: number, texto: string) => {
      if (UNIDADES_DE_EXIBICAO.has(palavra) && /\d\s*$/.test(texto.slice(0, indice))) return trecho;
      return separador + palavra.charAt(0).toLocaleUpperCase("pt-BR") + palavra.slice(1);
    });
  return expandirAbreviacaoFiscal(nome);
}

const UNIDADES_FISCAIS_ALTERNATIVAS: Readonly<Record<string, string>> = {
  gr: "g", lt: "l", lts: "l", und: "un", unid: "un",
};

const UNIDADES_DE_EXIBICAO = new Set(["kg", "mg", "g", "ml", "l", "cm", "mm", "m", "un", "a", "v"]);
