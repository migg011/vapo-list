import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Item, Category } from '../types';
import { formatBRL } from '../utils/formatting/formatCurrency';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendente',
  bought: 'Comprado',
  skip: 'Pular',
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
    const price = typeof it.price === 'number' ? it.price : 0;
    const sub = price * it.qty;
    projected += sub;
    if (it.status === 'bought') spent += sub;
  });

  // Cabeçalho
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

  // Tabela
  autoTable(doc, {
    startY: 120,
    head: [['Item', 'Qtd', 'Categoria', 'Preço un.', 'Subtotal', 'Status']],
    body: items.map((it) => {
      const price = typeof it.price === 'number' ? it.price : 0;
      const subtotal = price * it.qty;
      return [
        it.name,
        String(it.qty),
        catName(it.categoryId),
        price > 0 ? formatBRL(price) : '—',
        price > 0 ? formatBRL(subtotal) : '—',
        STATUS_LABEL[it.status] ?? it.status,
      ];
    }),
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 6 },
    headStyles: {
      fillColor: [22, 163, 74], // green-600
      textColor: 255,
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [240, 253, 244] }, // green-50
    bodyStyles: { textColor: [31, 41, 55] }, // slate-800
    columnStyles: {
      1: { halign: 'center', cellWidth: 40 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'center' },
    },
  });

  doc.save(`lista-compras-${new Date().toISOString().slice(0, 10)}.pdf`);
}
