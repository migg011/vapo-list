import { PALAVRAS_DE_PARADA_DO_NOME_FISCAL } from "@/constantes/nomesDeProduto";
import { removerEanDoInicio } from "@/servicos/ean/extracao";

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

// Regex única sobre pontos de código (bandeira `u`): a varredura por
// caractere com `.some` sobre as faixas rodava por token de TODA a NFC-e.
// As faixas são exatamente as mesmas de antes (invisíveis + emoji viram
// espaço); `\t` fica fora da classe e é tratado pela regra final.
const PADRAO_DE_CARACTERES_DE_RUIDO =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00A0\u00AD\u2000-\u200A\u200B-\u200F\u2028-\u202F\u205F\u2060-\u2064\u3000\uFEFF\u2600-\u26FF\u2700-\u27BF\uFE00-\uFE0F\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}\u{1F100}-\u{1F64F}\u{1F300}-\u{1F9FF}\u{1F680}-\u{1F6FF}\u{1FA00}-\u{1FAFF}]/gu;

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
