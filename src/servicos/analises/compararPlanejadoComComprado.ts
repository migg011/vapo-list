import { normalizarOrdenadoParaDeduplicar, normalizarParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { formatarNomeFiscalParaLista } from "@/servicos/nfce/normalizarNomeDaNfce";
import type { ItemDoHistorico } from "@/tipos";
import { calcularSubtotalDoItem } from "./calculos";

export interface LinhaDaComparacao {
  comprado: ItemDoHistorico;
  gasto: number;
  planejados: ItemDoHistorico[];
  situacao: "encontrado" | "conferir" | "semCorrespondencia";
}

function calcularValorDaLinha(item: ItemDoHistorico): number {
  if (typeof item.totalPrice === "number" && Number.isFinite(item.totalPrice)) return item.totalPrice;
  if (typeof item.price === "number" && item.price < 0 && Number.isFinite(item.price)) {
    return Number.isFinite(item.qty) && item.qty > 0 ? item.price * item.qty : item.price;
  }
  return calcularSubtotalDoItem(item);
}

export interface ComparacaoDaCompra {
  linhas: LinhaDaComparacao[];
  semCompraIdentificada: ItemDoHistorico[];
  gastoEncontrado: number;
  gastoAConferir: number;
  gastoSemCorrespondencia: number;
}

function chaveDoNome(nome: string): string {
  return normalizarOrdenadoParaDeduplicar(formatarNomeFiscalParaLista(nome));
}

const TOKENS_SEM_IDENTIDADE = new Set([
  "de", "do", "da", "dos", "das", "com", "sem", "para", "e", "c", "s",
  "kg", "g", "mg", "ml", "l", "un", "lt", "pct", "pc", "cx",
]);

function tokensDoNome(nome: string): string[] {
  return normalizarParaDeduplicar(formatarNomeFiscalParaLista(nome)).split(" ")
    .filter((token) => token.length >= 2 && !/\d/.test(token) && !TOKENS_SEM_IDENTIDADE.has(token));
}

function podeCorresponder(planejado: ItemDoHistorico, comprado: ItemDoHistorico): boolean {
  const primeiros = tokensDoNome(planejado.name);
  const segundos = new Set(tokensDoNome(comprado.name));
  return primeiros.some((token) => segundos.has(token));
}

export function compararPlanejadoComComprado({
  planejados, comprados,
}: { planejados: readonly ItemDoHistorico[]; comprados: readonly ItemDoHistorico[] }): ComparacaoDaCompra {
  const ativos = planejados.filter((item) => item.status !== STATUS_DO_ITEM.IGNORADO);
  const encontrados = new Set<ItemDoHistorico>();
  const linhas = comprados.map((comprado): LinhaDaComparacao => {
    const gasto = calcularValorDaLinha(comprado);
    const chave = chaveDoNome(comprado.name);
    const exatos = chave ? ativos.filter((item) => chaveDoNome(item.name) === chave) : [];
    if (exatos.length === 1) {
      encontrados.add(exatos[0]);
      return { comprado, gasto, planejados: exatos, situacao: "encontrado" };
    }
    const candidatos = exatos.length ? exatos : ativos.filter((item) => podeCorresponder(item, comprado));
    return {
      comprado, gasto, planejados: candidatos,
      situacao: candidatos.length ? "conferir" : "semCorrespondencia",
    };
  });
  const somarGasto = (situacao: LinhaDaComparacao["situacao"]): number => Math.round(
    linhas.filter((linha) => linha.situacao === situacao)
      .reduce((total, linha) => total + linha.gasto, 0) * 100,
  ) / 100;
  return {
    linhas,
    semCompraIdentificada: ativos.filter((item) => !encontrados.has(item)),
    gastoEncontrado: somarGasto("encontrado"),
    gastoAConferir: somarGasto("conferir"),
    gastoSemCorrespondencia: somarGasto("semCorrespondencia"),
  };
}
