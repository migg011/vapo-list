import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Item, Category, HistoryRecord } from '@/types';
import { formatBRL } from '@/utils/formatting/formatCurrency';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendente',
  bought: 'Comprado',
  skip: 'Pausado',
};

/**
 * Gera e baixa um PDF profissional com a lista de compras.
 * Cabeçalho: data + total gasto.
 * Tabela: Item | Qtd | Categoria | Preço unit. | Subtotal | Status.
 */
export function exportShoppingListPDF(
  items: Item[],
  categories: Category[],
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const catName = (id: string) =>
    categories.find((c) => c.id === id)?.name ?? id;

  let spent = 0;
  let projected = 0;
  items.forEach((it) => {
    if (it.status === 'skip') return;
    const sub = typeof it.totalPrice === 'number' && Number.isFinite(it.totalPrice) && it.totalPrice >= 0
      ? it.totalPrice
      : (() => {
          const price = typeof it.price === 'number' && Number.isFinite(it.price) && it.price >= 0 ? it.price : 0;
          const qty = typeof it.qty === 'number' && Number.isFinite(it.qty) && it.qty > 0 ? it.qty : 1;
          return price * qty;
        })();
    if (!Number.isFinite(sub)) return;
    if (
      typeof it.totalPrice === 'number' &&
      typeof it.price === 'number' &&
      Number.isFinite(it.price) &&
      it.price >= 0 &&
      typeof it.qty === 'number' &&
      it.qty > 0
    ) {
      const recomputed = it.price * it.qty;
      if (Math.abs(recomputed - it.totalPrice) > 0.02) {
        console.warn(
          `[FinancialAssertion] Export subtotal mismatch: totalPrice=${it.totalPrice} vs price*qty=${recomputed}`,
          it,
        );
      }
    }
    projected += sub;
    if (it.status === 'bought') spent += sub;
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Lista de Compras', 40, 50);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Data: ${today}`, 40, 70);
  doc.text(`Total gasto: ${formatBRL(spent)}`, 40, 85);
  doc.text(`Total projetado: ${formatBRL(projected)}`, 40, 100);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 120,
    head: [['Item', 'Qtd', 'Categoria', 'Preço un.', 'Subtotal', 'Status']],
    body: items.map((it) => {
      const price = typeof it.price === 'number' && Number.isFinite(it.price) && it.price >= 0 ? it.price : 0;
      const qty = typeof it.qty === 'number' && Number.isFinite(it.qty) && it.qty > 0 ? it.qty : 1;
      const subtotal = typeof it.totalPrice === 'number' && Number.isFinite(it.totalPrice) && it.totalPrice >= 0
        ? it.totalPrice
        : price * qty;
      if (
        typeof it.totalPrice === 'number' &&
        typeof it.price === 'number' &&
        Number.isFinite(it.price) &&
        it.price >= 0 &&
        typeof it.qty === 'number' &&
        it.qty > 0
      ) {
        const recomputed = it.price * it.qty;
        if (Math.abs(recomputed - it.totalPrice) > 0.02) {
          console.warn(
            `[FinancialAssertion] Export table subtotal mismatch: totalPrice=${it.totalPrice} vs price*qty=${recomputed}`,
            it,
          );
        }
      }
      return [
        it.name,
        String(qty),
        catName(it.categoryId),
        price > 0 ? formatBRL(price) : '—',
        price > 0 ? formatBRL(subtotal) : '—',
        STATUS_LABEL[it.status] ?? it.status,
      ];
    }),
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 6 },
    headStyles: {
      fillColor: [22, 163, 74],
      textColor: 255,
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [240, 253, 244] },
    bodyStyles: { textColor: [31, 41, 55] },
    columnStyles: {
      1: { halign: 'center', cellWidth: 40 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'center' },
    },
  });

  doc.save(`lista-compras-${new Date().toISOString().slice(0, 10)}.pdf`);
}

interface HistoryCategoryInfo {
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
export function exportHistoryPDF(
  record: HistoryRecord,
  categories: Category[],
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  const catName = (id: string) =>
    categories.find((c) => c.id === id)?.name ?? id;

  const finalizedDate = new Date(record.finalizedAt).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(`Relatório — ${record.monthName}`, 40, 50);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Fechado em: ${finalizedDate}`, 40, 70);
  doc.text(`Total gasto: ${formatBRL(record.totalSpent)}`, 40, 85);
  doc.text(`Total projetado: ${formatBRL(record.totalProjected)}`, 40, 100);
  doc.text(`Itens: ${record.itemsCount}`, 40, 115);
  doc.setTextColor(0);

  let yAfterSummary = 140;

  const categoryEntries: HistoryCategoryInfo[] = Object.entries(record.categoryTotals ?? {})
    .map(([id, cat]) => ({ id, name: cat.name, color: cat.color, spent: cat.spent, projected: cat.projected }))
    .sort((a, b) => b.spent - a.spent);

  if (categoryEntries.length > 0) {
    autoTable(doc, {
      startY: yAfterSummary,
      head: [['Categoria', 'Gasto', 'Projetado']],
      body: categoryEntries.map((cat) => [
        cat.name,
        formatBRL(cat.spent),
        formatBRL(cat.projected),
      ]),
      styles: { font: 'helvetica', fontSize: 10, cellPadding: 6 },
      headStyles: {
        fillColor: [22, 163, 74],
        textColor: 255,
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: [240, 253, 244] },
      bodyStyles: { textColor: [31, 41, 55] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
      },
    });
    const tableEnd = (doc as unknown as Record<string, unknown>).lastAutoTable as Record<string, number> | undefined;
    yAfterSummary = tableEnd?.finalY ? tableEnd.finalY + 20 : yAfterSummary + 100;
  }

  const items = record.items ?? [];
  if (items.length > 0) {
    autoTable(doc, {
      startY: yAfterSummary,
      head: [['Item', 'Qtd', 'Categoria', 'Preço un.', 'Subtotal', 'Status']],
      body: items.map((it) => {
        const price = typeof it.price === 'number' && Number.isFinite(it.price) && it.price >= 0 ? it.price : 0;
        const qty = typeof it.qty === 'number' && Number.isFinite(it.qty) && it.qty > 0 ? it.qty : 1;
        const subtotal = typeof it.totalPrice === 'number' && Number.isFinite(it.totalPrice) && it.totalPrice >= 0
          ? it.totalPrice
          : price * qty;
        return [
          it.name,
          String(qty),
          catName(it.categoryId),
          price > 0 ? formatBRL(price) : '—',
          price > 0 ? formatBRL(subtotal) : '—',
          STATUS_LABEL[it.status] ?? it.status,
        ];
      }),
      styles: { font: 'helvetica', fontSize: 10, cellPadding: 6 },
      headStyles: {
        fillColor: [22, 163, 74],
        textColor: 255,
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: [240, 253, 244] },
      bodyStyles: { textColor: [31, 41, 55] },
      columnStyles: {
        1: { halign: 'center', cellWidth: 40 },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'center' },
      },
    });
  }

  const safeMonthName = (record.monthName ?? "desconhecido")
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');

  doc.save(`historico-${record.id}-${safeMonthName}.pdf`);
}
