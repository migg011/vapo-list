import type { CorrespondenciasDaCompra, Item, ItemDoHistorico } from "@/tipos";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import { armazenamento } from "@/utilitarios/armazenamento";
import { gerarIdDeItemDaNfce } from "./identidadeDoItem";
import type { ResultadoDaConsultaDaNfce } from "./tipos";

export interface NotaPendente {
  chaveDeAcesso: string;
  itens: ItemDoHistorico[];
  listaUtilizada?: ItemDoHistorico[];
  correspondencias?: CorrespondenciasDaCompra;
  total?: number;
  /** Metadados lidos do HTML da SEFAZ (quando o portal os mostra). */
  nomeDaLoja?: string;
  dataDeEmissao?: string;
}

export interface CopiaDaLista {
  salvaEm: number;
  itens: ItemDoHistorico[];
}

export interface ComprasPreservadas {
  notas: NotaPendente[];
  copia: CopiaDaLista | null;
}

const COMPRAS_VAZIAS: ComprasPreservadas = { notas: [], copia: null };

export function chaveDasComprasPreservadas(idDaSala: string, uid: string): string {
  return `compras-preservadas:${JSON.stringify([idDaSala, uid])}:`;
}

export function lerComprasPreservadas(chave: string | null): ComprasPreservadas {
  if (!chave) return COMPRAS_VAZIAS;
  const copia = armazenamento.get<CopiaDaLista | null>(`${chave}copia`, null);
  const notas = armazenamento.listarChavesComPrefixo(`${chave}nota:`)
    .map((identificador) => armazenamento.get<NotaPendente | null>(identificador, null))
    .filter((nota): nota is NotaPendente => Boolean(nota && typeof nota.chaveDeAcesso === "string" && Array.isArray(nota.itens)));
  return { notas, copia: copia && Array.isArray(copia.itens) ? copia : null };
}

function gravarDadoPreservado(chave: string, dado: CopiaDaLista | NotaPendente): void {
  const texto = JSON.stringify(dado);
  armazenamento.gravarTexto(chave, texto);
  if (armazenamento.lerTexto(chave) !== texto) {
    throw new ErroDePersistencia("Não foi possível guardar os dados neste navegador.");
  }
}

export function guardarCopiaDaLista(chave: string, copia: CopiaDaLista): void {
  gravarDadoPreservado(`${chave}copia`, copia);
}

export function guardarNotaPendente(chave: string, nota: NotaPendente): void {
  gravarDadoPreservado(`${chave}nota:${nota.chaveDeAcesso}`, nota);
}

export function removerNotaPendente(chave: string, nota: NotaPendente): void {
  const identificador = `${chave}nota:${nota.chaveDeAcesso}`;
  armazenamento.removerTexto(identificador);
  if (armazenamento.lerTexto(identificador) !== null) {
    throw new ErroDePersistencia("A nota foi registrada, mas ainda aparece entre as pendências deste navegador.");
  }
}

function guardarCamposDoItem(item: ItemDoHistorico): ItemDoHistorico {
  return {
    id: item.id, name: item.name, categoryId: item.categoryId, qty: item.qty, status: item.status,
    ...(typeof item.price === "number" ? { price: item.price } : {}),
    ...(typeof item.totalPrice === "number" ? { totalPrice: item.totalPrice } : {}),
  };
}

export function copiarLista(itens: Item[]): CopiaDaLista {
  return { salvaEm: Date.now(), itens: itens.map(guardarCamposDoItem) };
}

export function prepararNotaPendente(
  consulta: Extract<ResultadoDaConsultaDaNfce, { kind: "success" }>,
  copia?: CopiaDaLista,
): NotaPendente {
  return {
    chaveDeAcesso: consulta.accessKey,
    total: consulta.totalValue,
    ...(consulta.nomeDaLoja ? { nomeDaLoja: consulta.nomeDaLoja } : {}),
    ...(consulta.dataDeEmissao ? { dataDeEmissao: consulta.dataDeEmissao } : {}),
    ...(copia ? { listaUtilizada: copia.itens.map(guardarCamposDoItem) } : {}),
    itens: consulta.items.map((item, indice) => guardarCamposDoItem({
      ...item,
      id: gerarIdDeItemDaNfce(consulta.accessKey, indice),
      status: STATUS_DO_ITEM.COMPRADO,
    })),
  };
}
