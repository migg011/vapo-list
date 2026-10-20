import { PALAVRAS_DE_PARADA_DO_NOME_FISCAL } from "@/constantes/nomesDeProduto";
import { removerEanDoInicio } from "@/services/ean/extracao";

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

const FAIXAS_DE_CARACTERES_INVISIVEIS: Array<[number, number]> = [
  [0x0000, 0x0008], [0x000B, 0x000C], [0x000E, 0x001F],
  [0x007F, 0x007F], [0x00A0, 0x00A0],
  [0x200B, 0x200F], [0x2028, 0x202F], [0xFEFF, 0xFEFF],
  [0x2060, 0x2064], [0x00AD, 0x00AD],
  [0x2000, 0x200A], [0x205F, 0x205F], [0x3000, 0x3000],
];

function ehInvisivel(codigo: number): boolean {
  return FAIXAS_DE_CARACTERES_INVISIVEIS.some(
    ([inicio, fim]) => codigo >= inicio && codigo <= fim,
  );
}

function ehEmoji(codigo: number): boolean {
  return (
    (codigo >= 0x1F300 && codigo <= 0x1F9FF) ||
    (codigo >= 0x1FA00 && codigo <= 0x1FAFF) ||
    (codigo >= 0x2600 && codigo <= 0x26FF) ||
    (codigo >= 0x2700 && codigo <= 0x27BF) ||
    (codigo >= 0xFE00 && codigo <= 0xFE0F) ||
    (codigo >= 0x1F000 && codigo <= 0x1F02F) ||
    (codigo >= 0x1F0A0 && codigo <= 0x1F0FF) ||
    (codigo >= 0x1F100 && codigo <= 0x1F64F) ||
    (codigo >= 0x1F680 && codigo <= 0x1F6FF)
  );
}

function removerRuido(texto: string): string {
  let resultado = texto
    .replace(/<[^>]*>/g, " ")
    .normalize("NFC");
  resultado = Array.from(resultado)
    .map((caractere) => {
      const codigo = caractere.codePointAt(0) ?? 0;
      if (ehInvisivel(codigo) || ehEmoji(codigo)) return " ";
      return caractere;
    })
    .join("");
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
