import { STATUS_DO_ITEM } from "@/constantes/categorias";
import type { Item } from "@/tipos";

/**
 * Situação do checkbox do cabeçalho de categoria:
 *
 * - `vazio`     — nenhum item elegível (sem itens, ou só ignorados);
 * - `pendente`  — nenhum comprado → clicar marca tudo como comprado;
 * - `parcial`   — parte comprada → clicar completa a marcação;
 * - `comprado`  — todos comprados → clicar volta tudo para pendente.
 *
 * Itens IGNORADOS não participam do lote: são uma pausa explícita do
 * usuário e não devem virar de status por uma ação de categoria.
 */
export type SituacaoDoLoteDaCategoria = "vazio" | "pendente" | "parcial" | "comprado";

export function descreverLoteDaCategoria(
  itens: Item[],
): SituacaoDoLoteDaCategoria {
  const elegiveis = itens.filter((item) => item.status !== STATUS_DO_ITEM.IGNORADO);
  if (elegiveis.length === 0) return "vazio";

  const comprados = elegiveis.filter(
    (item) => item.status === STATUS_DO_ITEM.COMPRADO,
  ).length;

  if (comprados === 0) return "pendente";
  if (comprados === elegiveis.length) return "comprado";
  return "parcial";
}

/**
 * Próximo status do lote: completa a marcação quando ainda falta gente e
 * desmarca quando o grupo inteiro já está comprado.
 */
export function proximoStatusDoLote(
  situacao: SituacaoDoLoteDaCategoria,
): typeof STATUS_DO_ITEM.COMPRADO | typeof STATUS_DO_ITEM.PENDENTE {
  return situacao === "comprado"
    ? STATUS_DO_ITEM.PENDENTE
    : STATUS_DO_ITEM.COMPRADO;
}
