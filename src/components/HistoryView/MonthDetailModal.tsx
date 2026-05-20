import { useMemo, memo, useState } from 'react';
import { TrendingUp, TrendingDown, BarChart3, Wallet, Package, X, Trash2, AlertTriangle, Download } from 'lucide-react';
import { formatBRL } from '@/utils/formatting/formatCurrency';
import type { HistoryRecord } from '@/types';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface MonthDetailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: HistoryRecord | null;
  previousRecord?: HistoryRecord | null;
  onDeleteRecord?: (id: string) => void;
  onExportRecord?: (record: HistoryRecord) => void;
}

function MonthDetailModalComponent({
  open,
  onOpenChange,
  record,
  previousRecord,
  onDeleteRecord,
  onExportRecord,
}: MonthDetailModalProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const categoryData = useMemo(() => {
    if (!record?.categoryTotals) return [];

    return Object.entries(record.categoryTotals)
      .map(([id, cat]) => ({
        id,
        name: cat.name,
        color: cat.color,
        spent: cat.spent,
        percentage: record.totalSpent > 0 ? (cat.spent / record.totalSpent) * 100 : 0,
      }))
      .sort((a, b) => b.spent - a.spent);
  }, [record]);

  const comparison = useMemo(() => {
    if (!previousRecord || !record) return null;

    const diff = record.totalSpent - previousRecord.totalSpent;
    const pctChange = previousRecord.totalSpent > 0
      ? ((diff / previousRecord.totalSpent) * 100)
      : 0;

    return { diff, pctChange, direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'same' };
  }, [record, previousRecord]);

  const topCategories = useMemo(() => categoryData.slice(0, 6), [categoryData]);

  const handleDelete = () => {
    if (record && onDeleteRecord) {
      onDeleteRecord(record.id);
      setShowDeleteConfirm(false);
      onOpenChange(false);
    }
  };

  if (!record) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto p-6 sm:p-7">
          <button
            onClick={() => onOpenChange(false)}
            className="absolute right-4 top-4 w-8 h-8 rounded-full bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center transition-colors z-10"
          >
            <X className="h-4 w-4 text-emerald-700" />
          </button>

          <DialogHeader className="pb-5 border-b border-border pr-12">
            <DialogTitle className="text-xl font-semibold tracking-tight flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-100">
                <BarChart3 className="h-5 w-5 text-emerald-700" />
              </div>
              Resumo do mês de {record.monthName}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6 pt-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="h-1 bg-blue-500" />
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-blue-500 shrink-0" />
                    <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Projetado</span>
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-slate-800 leading-none">
                    {formatBRL(record.totalProjected)}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="h-1 bg-emerald-500" />
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-5 w-5 text-emerald-500 shrink-0" />
                    <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Total Gasto</span>
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-emerald-700 leading-none">
                    {formatBRL(record.totalSpent)}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="h-1 bg-purple-500" />
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Package className="h-5 w-5 text-purple-500 shrink-0" />
                    <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Itens</span>
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-slate-800 leading-none">
                    {record.itemsCount}
                  </div>
                </div>
              </div>
            </div>

            {comparison && (
              <div className="flex items-center gap-4 px-5 py-4 bg-slate-50 rounded-lg border border-slate-200">
                {comparison.direction === 'up' && (
                  <>
                    <div className="p-1.5 rounded-full bg-red-100 shrink-0">
                      <TrendingUp className="h-4 w-4 text-red-600" />
                    </div>
                    <span className="text-sm text-slate-600">
                      <span className="font-semibold text-red-600">+{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                    </span>
                  </>
                )}
                {comparison.direction === 'down' && (
                  <>
                    <div className="p-1.5 rounded-full bg-emerald-100 shrink-0">
                      <TrendingDown className="h-4 w-4 text-emerald-600" />
                    </div>
                    <span className="text-sm text-slate-600">
                      <span className="font-semibold text-emerald-600">{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                    </span>
                  </>
                )}
                {comparison.direction === 'same' && (
                  <>
                    <div className="p-1.5 rounded-full bg-slate-200 shrink-0">
                      <TrendingDown className="h-4 w-4 text-slate-500" />
                    </div>
                    <span className="text-sm text-slate-600">
                      <span className="font-semibold">0%</span> versus mês anterior
                    </span>
                  </>
                )}
              </div>
            )}

            {topCategories.length > 0 && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold tracking-wide text-slate-700">Gastos por categoria</h3>
                <div className="space-y-2.5">
                  {topCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-semibold text-slate-800 truncate min-w-0 text-sm">
                          {cat.name}
                        </span>
                        <span className="font-extrabold text-slate-800 whitespace-nowrap tabular-nums text-sm">
                          {formatBRL(cat.spent)}
                        </span>
                      </div>
                      <div className="mt-3 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(cat.percentage, 100)}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {(onDeleteRecord || onExportRecord) && (
            <div className="pt-5 mt-6 border-t border-border flex items-center justify-between">
              {onExportRecord && (
                <button
                  onClick={() => record && onExportRecord(record)}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Exportar PDF
                </button>
              )}
              {onDeleteRecord && (
                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-md transition-colors ml-auto"
                >
                  <Trash2 className="h-4 w-4" />
                  Excluir este mês
                </button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-red-100">
                <AlertTriangle className="h-5 w-5 text-red-600" />
              </div>
              <AlertDialogTitle>Excluir histórico?</AlertDialogTitle>
            </div>
          </AlertDialogHeader>
          <AlertDialogDescription className="text-slate-600">
            O histórico de <span className="font-semibold text-slate-800">{record?.monthName}</span> será removido permanentemente.
            Todos os dados financeiros, categorias e informações relacionadas a este mês serão perdidos.
          </AlertDialogDescription>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg"
            >
              Sim, excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export const MonthDetailModal = memo(MonthDetailModalComponent, (prevProps, nextProps) => {
  return (
    prevProps.open === nextProps.open &&
    prevProps.record?.id === nextProps.record?.id &&
    prevProps.previousRecord?.id === nextProps.previousRecord?.id
  );
});