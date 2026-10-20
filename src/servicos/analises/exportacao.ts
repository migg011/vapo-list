import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Categoria, RegistroDoHistorico } from "@/tipos";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { calcularSubtotalDoItem } from "./calculos";
import type { ItemParaRelatorio } from "./tipos";

const ROTULO_DE_STATUS: Record<string, string> = {
  pending: "Pendente",
  bought: "Comprado",
  skip: "Pausado",
};

const COR_DE_FUNDO_DO_CABECALHO: [number, number, number] = [22, 163, 74];
const COR_DE_FUNDO_DAS_LINHAS_ALTERNADAS: [number, number, number] = [240, 253, 244];
const COR_DO_TEXTO: [number, number, number] = [31, 41, 55];
const MARGEM = 40;
// Posições verticais do PDF (em pontos). Preservadas como estavam para não
// alterar o layout do documento gerado.
const Y_DO_TITULO = 50;
const Y_DA_DATA = 70;
const Y_DO_TOTAL_GASTO = 85;
const Y_DO_TOTAL_PROJETADO = 100;
const Y_DA_CONTAGEM_DE_ITENS = 115;
const Y_DA_TABELA_DE_ITENS = 120;
const Y_DO_RESUMO_DO_HISTORICO = 140;

function nomeDaCategoria(categories: Categoria[], id: string): string {
  return categories.find((c) => c.id === id)?.name ?? id;
}

function linhaDoItem(item: ItemParaRelatorio, categories: Categoria[]): string[] {
  const preco = typeof item.price === "number" && Number.isFinite(item.price) && item.price >= 0 ? item.price : 0;
  const quantidade = typeof item.qty === "number" && Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
  const subtotal = calcularSubtotalDoItem(item);
  return [
    item.name,
    String(quantidade),
    nomeDaCategoria(categories, item.categoryId),
    preco > 0 ? formatarMoeda(preco) : "—",
    preco > 0 ? formatarMoeda(subtotal) : "—",
    ROTULO_DE_STATUS[item.status] ?? item.status,
  ];
}

/**
 * Gera e baixa um PDF profissional com a lista de compras.
 * Cabeçalho: data + total gasto.
 * Tabela: Item | Qtd | Categoria | Preço un. | Subtotal | Status.
 */
export function exportarListaDeComprasEmPdf(
  items: ItemParaRelatorio[],
  categories: Categoria[],
): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const hoje = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  let spent = 0;
  let projected = 0;
  for (const item of items) {
    if (item.status === "skip") continue;
    const subtotal = calcularSubtotalDoItem(item);
    projected += subtotal;
    if (item.status === "bought") spent += subtotal;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Lista de Compras", MARGEM, Y_DO_TITULO);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Data: ${hoje}`, MARGEM, Y_DA_DATA);
  doc.text(`Total gasto: ${formatarMoeda(spent)}`, MARGEM, Y_DO_TOTAL_GASTO);
  doc.text(`Total projetado: ${formatarMoeda(projected)}`, MARGEM, Y_DO_TOTAL_PROJETADO);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: Y_DA_TABELA_DE_ITENS,
    head: [["Item", "Qtd", "Categoria", "Preço un.", "Subtotal", "Status"]],
    body: items.map((item) => linhaDoItem(item, categories)),
    styles: { font: "helvetica", fontSize: 10, cellPadding: 6 },
    headStyles: {
      fillColor: COR_DE_FUNDO_DO_CABECALHO,
      textColor: 255,
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: COR_DE_FUNDO_DAS_LINHAS_ALTERNADAS },
    bodyStyles: { textColor: COR_DO_TEXTO },
    columnStyles: {
      1: { halign: "center", cellWidth: 40 },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "center" },
    },
  });

  doc.save(`lista-compras-${new Date().toISOString().slice(0, 10)}.pdf`);
}

interface DadosDaCategoriaDoHistorico {
  id: string;
  name: string;
  color: string;
  spent: number;
  projected: number;
}

/**
 * Gera e baixa um PDF de um mês histórico congelado.
 * O documento reflete exatamente o snapshot do período, sem depender da lista ativa.
 */
export function exportarHistoricoEmPdf(
  record: RegistroDoHistorico,
  categories: Categoria[],
): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });

  const dataDeFechamento = new Date(record.finalizedAt).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(`Relatório — ${record.monthName}`, MARGEM, Y_DO_TITULO);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Fechado em: ${dataDeFechamento}`, MARGEM, Y_DA_DATA);
  doc.text(`Total gasto: ${formatarMoeda(record.totalSpent)}`, MARGEM, Y_DO_TOTAL_GASTO);
  doc.text(`Total projetado: ${formatarMoeda(record.totalProjected)}`, MARGEM, Y_DO_TOTAL_PROJETADO);
  doc.text(`Itens: ${record.itemsCount}`, MARGEM, Y_DA_CONTAGEM_DE_ITENS);
  doc.setTextColor(0);

  let yAposResumo = Y_DO_RESUMO_DO_HISTORICO;

  const categoriasDoHistorico: DadosDaCategoriaDoHistorico[] = Object.entries(
    record.categoryTotals ?? {},
  )
    .map(([id, categoria]) => ({
      id,
      name: categoria.name,
      color: categoria.color,
      spent: categoria.spent,
      projected: categoria.projected,
    }))
    .sort((a, b) => b.spent - a.spent);

  if (categoriasDoHistorico.length > 0) {
    autoTable(doc, {
      startY: yAposResumo,
      head: [["Categoria", "Gasto", "Projetado"]],
      body: categoriasDoHistorico.map((categoria) => [
        categoria.name,
        formatarMoeda(categoria.spent),
        formatarMoeda(categoria.projected),
      ]),
      styles: { font: "helvetica", fontSize: 10, cellPadding: 6 },
      headStyles: {
        fillColor: COR_DE_FUNDO_DO_CABECALHO,
        textColor: 255,
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: COR_DE_FUNDO_DAS_LINHAS_ALTERNADAS },
      bodyStyles: { textColor: COR_DO_TEXTO },
      columnStyles: {
        1: { halign: "right" },
        2: { halign: "right" },
      },
    });
    const fimDaTabela = (doc as unknown as Record<string, unknown>).lastAutoTable as
      | Record<string, number>
      | undefined;
    yAposResumo = fimDaTabela?.finalY ? fimDaTabela.finalY + 20 : yAposResumo + 100;
  }

  const items = record.items ?? [];
  if (items.length > 0) {
    autoTable(doc, {
      startY: yAposResumo,
      head: [["Item", "Qtd", "Categoria", "Preço un.", "Subtotal", "Status"]],
      body: items.map((item) => linhaDoItem(item, categories)),
      styles: { font: "helvetica", fontSize: 10, cellPadding: 6 },
      headStyles: {
        fillColor: COR_DE_FUNDO_DO_CABECALHO,
        textColor: 255,
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: COR_DE_FUNDO_DAS_LINHAS_ALTERNADAS },
      bodyStyles: { textColor: COR_DO_TEXTO },
      columnStyles: {
        1: { halign: "center", cellWidth: 40 },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "center" },
      },
    });
  }

  const nomeDoMesSeguro = (record.monthName ?? "desconhecido")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");

  doc.save(`historico-${record.id}-${nomeDoMesSeguro}.pdf`);
}
