import { CATEGORIAS_PADRAO, STATUS_DO_ITEM } from "@/constantes/categorias";
import { gerarPrefixoDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import type { ItemDoHistorico, RegistroDoHistorico } from "@/tipos";
import { calcularSubtotalDoItem } from "./calculos";

interface GastoPorProduto {
  nome: string;
  quantidade: number;
  gasto: number;
}

interface GastosDaCategoria {
  id: string;
  nome: string;
  cor: string;
  gasto: number;
  produtos: GastoPorProduto[];
}

export function obterListaUtilizada(registro: RegistroDoHistorico): ItemDoHistorico[] {
  if (registro.listaUtilizada) return registro.listaUtilizada;

  const prefixos = registro.notasFiscais?.map((nota) => gerarPrefixoDeItemDaNfce(nota.chaveDeAcesso)) ?? [];
  return (registro.items ?? []).filter((item) => !prefixos.some((prefixo) => item.id.startsWith(prefixo)));
}

function agruparProdutosComprados(registro: RegistroDoHistorico): Map<string, Map<string, GastoPorProduto>> {
  const categorias = new Map<string, Map<string, GastoPorProduto>>();

  for (const item of registro.items ?? []) {
    if (item.status !== STATUS_DO_ITEM.COMPRADO) continue;
    const produtos = categorias.get(item.categoryId) ?? new Map<string, GastoPorProduto>();
    const nome = item.name.trim();
    const chave = nome.toLocaleLowerCase("pt-BR");
    const produto = produtos.get(chave) ?? { nome, quantidade: 0, gasto: 0 };
    produto.quantidade += item.qty;
    produto.gasto += calcularSubtotalDoItem(item);
    produtos.set(chave, produto);
    categorias.set(item.categoryId, produtos);
  }

  return categorias;
}

export function detalharGastosPorCategoria(registro: RegistroDoHistorico): GastosDaCategoria[] {
  const agrupados = agruparProdutosComprados(registro);
  const totais = new Map(Object.entries(registro.categoryTotals ?? {}));
  const ids = new Set([...totais.keys(), ...agrupados.keys()]);

  return Array.from(ids, (id) => {
    const total = totais.get(id);
    const categoria = CATEGORIAS_PADRAO.find((padrao) => padrao.id === id);
    const produtos = Array.from(agrupados.get(id)?.values() ?? []).sort(
      (primeiro, segundo) => segundo.gasto - primeiro.gasto || primeiro.nome.localeCompare(segundo.nome, "pt-BR"),
    );

    return {
      id,
      nome: total?.name ?? categoria?.name ?? id,
      cor: total?.color ?? categoria?.color ?? "currentColor",
      gasto: total?.spent ?? produtos.reduce((soma, produto) => soma + produto.gasto, 0),
      produtos,
    };
  }).sort((primeira, segunda) => segunda.gasto - primeira.gasto);
}
