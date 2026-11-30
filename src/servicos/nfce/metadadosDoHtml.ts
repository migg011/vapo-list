import { removerHtml } from "./utilitarios";

export interface MetadadosDaNotaFiscal {
  nomeDaLoja?: string;
  /** Data de emissão no formato `AAAA-MM-DD` (o parser só a conhece se vier do HTML). */
  dataDeEmissao?: string;
}

const LIMITE_DO_NOME = 120;

const ROTULO_DE_EMISSAO = /(?:data\s+de\s+emiss[ãa]o|data\s+da\s+emiss[ãa]o|emiss[ãa]o)/i;
const ROTULO_DE_LOJA = /(?:raz[ãa]o\s+social|nome\s+fantasia|emitente)/i;
const PADRAO_DE_DATA = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;

// O nome da loja nunca começa por um rótulo de dado cadastral: corta no
// primeiro deles para não arrastar "CNPJ: ..." junto do emitente.
const CORTE_DO_NOME =
  /\b(?:CNPJ|CPF|Inscri[çc][ãa]o|Endere[çc]o|Rua|Av\.?|Avenida|Pra[çc]a|Rodovia|Telefone|Fone|CEP|Bairro|Cidade)\b/i;

const PADROES_DE_DATA_ROTULADA = [
  /data\s+de\s+emiss[ãa]o[^\d]{0,24}(\d{1,2}\/\d{1,2}\/\d{4})/i,
  /data\s+da\s+emiss[ãa]o[^\d]{0,24}(\d{1,2}\/\d{1,2}\/\d{4})/i,
  /emiss[ãa]o[^\d]{0,24}(\d{1,2}\/\d{1,2}\/\d{4})/i,
];

const SELECTORES_DE_TEXTO =
  "td, th, div, span, p, li, strong, b, h1, h2, h3, h4";

function textoLimpo(elemento: Element): string {
  return removerHtml(elemento.textContent ?? "").replace(/\s+/g, " ").trim();
}

function dataValida(dia: number, mes: number, ano: number): boolean {
  if (ano < 2006 || mes < 1 || mes > 12 || dia < 1) return false;
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === mes - 1 &&
    data.getUTCDate() === dia
  );
}

function normalizarData(texto: string): string | undefined {
  const encontrada = PADRAO_DE_DATA.exec(texto);
  if (!encontrada) return undefined;
  const dia = Number(encontrada[1]);
  const mes = Number(encontrada[2]);
  const ano = Number(encontrada[3]);
  if (!dataValida(dia, mes, ano)) return undefined;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function pareceNomeDeLoja(texto: string): boolean {
  return texto.length >= 3 && texto.length <= LIMITE_DO_NOME && !/^\d/.test(texto);
}

function limparNomeDaLoja(texto: string): string | undefined {
  const semCadastro = texto.split(CORTE_DO_NOME)[0].trim();
  const semRotulo = semCadastro
    .replace(/^(?:emitente|raz[ãa]o\s+social|nome\s+fantasia)\s*[:-]?\s*/i, "")
    .trim();
  return pareceNomeDeLoja(semRotulo) ? semRotulo : undefined;
}

function nomeDoEmitente(elemento: Element): string | undefined {
  return limparNomeDaLoja(textoLimpo(elemento));
}

function nomeDaLojaPeloEmitente(doc: Document): string | undefined {
  const emissores = doc.querySelectorAll(
    '#emitente, [id*="emitente" i], [class*="emitente" i]',
  );
  for (const emissor of emissores) {
    const nome = nomeDoEmitente(emissor);
    if (nome) return nome;
  }
  return undefined;
}

function valorDepoisDoRotulo(texto: string, rotulo: RegExp): string | undefined {
  const encontrado = rotulo.exec(texto);
  if (!encontrado) return undefined;
  return texto
    .slice(encontrado.index + encontrado[0].length)
    .replace(/^[:\-\s]+/, "")
    .trim();
}

function nomeDaLojaPeloTexto(doc: Document): string | undefined {
  let melhor: string | undefined;
  for (const elemento of doc.querySelectorAll(SELECTORES_DE_TEXTO)) {
    const texto = textoLimpo(elemento);
    if (!texto || texto.length > LIMITE_DO_NOME + 40) continue;
    const valor = valorDepoisDoRotulo(texto, ROTULO_DE_LOJA);
    if (!valor) continue;
    const nome = limparNomeDaLoja(valor);
    if (!nome) continue;
    if (!melhor || nome.length < melhor.length) melhor = nome;
  }
  return melhor;
}

function dataPeloTexto(doc: Document): string | undefined {
  let melhorTexto: string | undefined;
  for (const elemento of doc.querySelectorAll(SELECTORES_DE_TEXTO)) {
    const texto = textoLimpo(elemento);
    if (!texto || texto.length > 140) continue;
    if (!ROTULO_DE_EMISSAO.test(texto) || !PADRAO_DE_DATA.test(texto)) continue;
    if (!melhorTexto || texto.length < melhorTexto.length) melhorTexto = texto;
  }
  return melhorTexto ? normalizarData(melhorTexto) : undefined;
}

function dataPelaRotulagemDoHtml(html: string): string | undefined {
  const texto = removerHtml(html).replace(/\s+/g, " ");
  for (const padrao of PADROES_DE_DATA_ROTULADA) {
    const encontrada = padrao.exec(texto);
    if (!encontrada) continue;
    const data = normalizarData(encontrada[1]);
    if (data) return data;
  }
  return undefined;
}

/**
 * Lê o nome da loja e a data de emissão do HTML devolvido pela SEFAZ.
 *
 * Os portais variam bastante no layout, então a leitura é por rótulo (texto
 * visível) com o bloco do emitente como primeira opção — nunca por uma classe
 * fixa de um estado só. O que não estiver no HTML simplesmente não aparece:
 * a chave continua dando CNPJ, UF e mês, e a tela degrada sem inventar dado.
 */
export function extrairMetadadosDoHtml(html: string): MetadadosDaNotaFiscal {
  if (!html || html.length < 50) return {};

  const doc = new DOMParser().parseFromString(html, "text/html");
  const nomeDaLoja = nomeDaLojaPeloEmitente(doc) ?? nomeDaLojaPeloTexto(doc);
  const dataDeEmissao = dataPeloTexto(doc) ?? dataPelaRotulagemDoHtml(html);

  return {
    ...(nomeDaLoja ? { nomeDaLoja } : {}),
    ...(dataDeEmissao ? { dataDeEmissao } : {}),
  };
}
