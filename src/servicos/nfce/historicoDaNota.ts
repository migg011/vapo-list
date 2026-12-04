import { calcularSubtotalDoItem, montarRegistroDoMes } from "@/servicos/analises/calculos";
import { obterListaUtilizada } from "@/servicos/analises/resumoDoMes";
import { metadadosDaChaveDeAcesso } from "@/servicos/nfce/metadadosDaChave";
import type { Categoria, RegistroDoHistorico } from "@/tipos";
import type { NotaPendente } from "./comprasPreservadas";

interface DadosDoHistoricoDaNota {
  chaveDoMes: string;
  nota: NotaPendente;
  categorias: Categoria[];
  anterior?: RegistroDoHistorico;
}

function somarMoeda(primeiro: number, segundo: number): number {
  return Math.round((primeiro + segundo) * 100) / 100;
}

export function montarHistoricoComNota({
  chaveDoMes, nota, categorias, anterior,
}: DadosDoHistoricoDaNota): RegistroDoHistorico {
  const compra = montarRegistroDoMes({
    chaveDoMes, categorias,
    itens: nota.itens.map((item) => ({ ...item, createdAt: 0 })),
  });
  const total = nota.total ?? nota.itens.reduce((soma, item) => somarMoeda(soma, calcularSubtotalDoItem(item)), 0);
  const categoryTotals = { ...anterior?.categoryTotals };
  for (const [id, categoria] of Object.entries(compra.categoryTotals)) {
    const anteriorDaCategoria = categoryTotals[id];
    categoryTotals[id] = anteriorDaCategoria ? {
      ...anteriorDaCategoria,
      spent: somarMoeda(anteriorDaCategoria.spent, categoria.spent),
      projected: somarMoeda(anteriorDaCategoria.projected, categoria.projected),
    } : categoria;
  }
  const principal = Object.entries(categoryTotals)
    .filter(([, categoria]) => categoria.spent > 0)
    .sort(([, primeira], [, segunda]) => segunda.spent - primeira.spent)[0];
  const listaUtilizada = anterior && obterListaUtilizada(anterior).length ? undefined : nota.listaUtilizada;
  const metadadosDaChave = metadadosDaChaveDeAcesso(nota.chaveDeAcesso);

  return {
    ...anterior,
    ...compra,
    ...(listaUtilizada?.length ? { listaUtilizada } : {}),
    items: [...(anterior?.items ?? []), ...compra.items],
    itemsCount: (anterior?.itemsCount ?? 0) + compra.itemsCount,
    // Cada nota soma o seu próprio total; o projetado usa a mesma base para o
    // mês fechado não misturar estimativa de lista com gasto real.
    totalSpent: somarMoeda(anterior?.totalSpent ?? 0, total),
    totalProjected: somarMoeda(anterior?.totalProjected ?? 0, total),
    categoryTotals,
    ...(principal ? { topCategoryId: principal[0], topCategoryName: principal[1].name } : {}),
    notasFiscais: [...(anterior?.notasFiscais ?? []), {
      chaveDeAcesso: nota.chaveDeAcesso,
      quantidadeDeItens: compra.itemsCount,
      total,
      ...(nota.nomeDaLoja ? { nomeDaLoja: nota.nomeDaLoja } : {}),
      ...(nota.dataDeEmissao ? { dataDeEmissao: nota.dataDeEmissao } : {}),
      ...(metadadosDaChave ? { cnpj: metadadosDaChave.cnpj, uf: metadadosDaChave.uf } : {}),
      ...(nota.itens.length ? { itens: nota.itens.map((item) => ({ ...item })) } : {}),
      ...(nota.listaUtilizada ? { listaUtilizada: nota.listaUtilizada.map((item) => ({ ...item })) } : {}),
      ...(nota.correspondencias ? { correspondencias: { ...nota.correspondencias } } : {}),
    }],
  };
}
