import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { formatarNomeFiscalParaLista } from "@/servicos/nfce/normalizarNomeDaNfce";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { chaveDoApelido } from "@/servicos/salas/chaveDoApelido";
import type { CorrespondenciasDaCompra, ItemDoHistorico } from "@/tipos";
import { calcularSubtotalDoItem } from "./calculos";
import { obterTipoDoProdutoParaComparacao } from "./tipoDoProdutoParaComparacao";

export interface LinhaDaComparacao {
  comprado: ItemDoHistorico;
  gasto: number;
  planejados: ItemDoHistorico[];
  situacao: "encontrado" | "confirmado" | "conferir" | "semCorrespondencia";
  /** Confirmado por apelido aprendido, não por um vínculo desta nota. */
  aprendido?: boolean;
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
  gastoConfirmado: number;
  gastoAConferir: number;
  gastoSemCorrespondencia: number;
}

function chaveDoNome(nome: string): string {
  return normalizarOrdenadoParaDeduplicar(formatarNomeFiscalParaLista(nome));
}

function podeCorresponder(planejado: ItemDoHistorico, comprado: ItemDoHistorico): boolean {
  const tipoPlanejado = obterTipoDoProdutoParaComparacao(planejado.name);
  return tipoPlanejado !== undefined && tipoPlanejado === obterTipoDoProdutoParaComparacao(comprado.name);
}

/**
 * O par já confirmado por um humano antes (apelido aprendido) tem prioridade
 * sobre qualquer heurística. Só vale quando o produto planejado ainda existe
 * na lista: apelido órfão não casa nada.
 */
function encontrarAprendido(
  comprado: ItemDoHistorico,
  ativos: readonly ItemDoHistorico[],
  apelidos: MapaDeApelidos,
): ItemDoHistorico | undefined {
  const chave = chaveDoApelido(comprado.name);
  if (!chave) return undefined;
  const apelido = apelidos[chave];
  if (!apelido) return undefined;
  const chavePlanejada = chaveDoNome(apelido.nomePlanejado);
  return chavePlanejada
    ? ativos.find((item) => chaveDoNome(item.name) === chavePlanejada)
    : undefined;
}

export function compararPlanejadoComComprado({
  planejados, comprados, correspondencias = {}, apelidos = {},
}: { planejados: readonly ItemDoHistorico[]; comprados: readonly ItemDoHistorico[]; correspondencias?: Readonly<CorrespondenciasDaCompra>; apelidos?: Readonly<MapaDeApelidos> }): ComparacaoDaCompra {
  const ativos = planejados.filter((item) => item.status !== STATUS_DO_ITEM.IGNORADO);
  const encontrados = new Set<ItemDoHistorico>();
  const linhas = comprados.map((comprado): LinhaDaComparacao => {
    const gasto = calcularValorDaLinha(comprado);
    const chave = chaveDoNome(comprado.name);
    const exatos = chave ? ativos.filter((item) => chaveDoNome(item.name) === chave) : [];
    const candidatos = exatos.length ? exatos : ativos.filter((item) => podeCorresponder(item, comprado));
    // A confirmação desta própria nota é a decisão mais específica e continua
    // desfazível; só depois entra o que a sala aprendeu.
    const idConfirmado = Object.prototype.hasOwnProperty.call(correspondencias, comprado.id) ? correspondencias[comprado.id] : undefined;
    const confirmado = candidatos.find((item) => item.id === idConfirmado);
    if (confirmado) {
      encontrados.add(confirmado);
      return { comprado, gasto, planejados: [confirmado], situacao: "confirmado" };
    }
    const aprendido = encontrarAprendido(comprado, ativos, apelidos);
    if (aprendido) {
      encontrados.add(aprendido);
      return { comprado, gasto, planejados: [aprendido], situacao: "confirmado", aprendido: true };
    }
    if (exatos.length === 1) {
      encontrados.add(exatos[0]);
      return { comprado, gasto, planejados: exatos, situacao: "encontrado" };
    }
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
    gastoConfirmado: somarGasto("confirmado"),
    gastoAConferir: somarGasto("conferir"),
    gastoSemCorrespondencia: somarGasto("semCorrespondencia"),
  };
}
