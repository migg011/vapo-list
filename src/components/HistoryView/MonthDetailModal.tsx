import { useMemo, memo, useState } from 'react';
import { TrendingUp, TrendingDown, BarChart3, Wallet, Package, X, Trash2, AlertTriangle } from 'lucide-react';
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
}

function MonthDetailModalComponent({
  open,
  onOpenChange,
  record,
  previousRecord,
  onDeleteRecord,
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

  const getCategoryBarColor = (index: number) => {
    const colors = ['bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-purple-500', 'bg-rose-500', 'bg-cyan-500'];
    return colors[index % colors.length];
  };

  const getCategoryBg = (index: number) => {
    const bgs = ['bg-blue-50', 'bg-emerald-50', 'bg-amber-50', 'bg-purple-50', 'bg-rose-50', 'bg-cyan-50'];
    return bgs[index % bgs.length];
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto p-6">
          {/* Botão X premium no header */}
          <button
            onClick={() => onOpenChange(false)}
            className="absolute right-4 top-4 w-8 h-8 rounded-full bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center transition-colors z-10"
          >
            <X className="h-4 w-4 text-emerald-700" />
          </button>

          <DialogHeader className="pb-4 border-b border-border pr-12">
            <DialogTitle className="text-xl font-semibold tracking-tight flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-100">
                <BarChart3 className="h-5 w-5 text-emerald-700" />
              </div>
              Resumo do mês de {record.monthName}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5 pt-4">
            {/* Cards com bordas coloridas no topo */}
            <div className="grid grid-cols-3 gap-3">
              {/* Projetado - borda azul */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="h-1 bg-blue-500" />
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <BarChart3 className="h-4 w-4 text-blue-500" />
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">Projetado</span>
                  </div>
                  <div className="text-2xl font-bold text-slate-800">{formatBRL(record.totalProjected)}</div>
                </div>
              </div>
              
              {/* Gasto - borda verde */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="h-1 bg-emerald-500" />
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Wallet className="h-4 w-4 text-emerald-500" />
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">Total Gasto</span>
                  </div>
                  <div className="text-2xl font-bold text-emerald-700">{formatBRL(record.totalSpent)}</div>
                </div>
              </div>
              
              {/* Itens - borda roxa */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="h-1 bg-purple-500" />
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Package className="h-4 w-4 text-purple-500" />
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">Itens</span>
                  </div>
                  <div className="text-2xl font-bold text-slate-800">{record.itemsCount}</div>
                </div>
              </div>
            </div>

            {/* Comparação mensal como mini insight card */}
            {comparison && (
              <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 rounded-lg border border-slate-200">
                {comparison.direction === 'up' && (
                  <>
                    <div className="p-1.5 rounded-full bg-red-100">
                      <TrendingUp className="h-4 w-4 text-red-600" />
                    </div>
                    <span className="text-sm text-slate-600">
                      <span className="font-semibold text-red-600">+{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                    </span>
                  </>
                )}
                {comparison.direction === 'down' && (
                  <>
                    <div className="p-1.5 rounded-full bg-emerald-100">
                      <TrendingDown className="h-4 w-4 text-emerald-600" />
                    </div>
                    <span className="text-sm text-slate-600">
                      <span className="font-semibold text-emerald-600">{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                    </span>
                  </>
                )}
                {comparison.direction === 'same' && (
                  <>
                    <div className="p-1.5 rounded-full bg-slate-200">
                      <TrendingDown className="h-4 w-4 text-slate-500" />
                    </div>
                    <span className="text-sm text-slate-600">
                      <span className="font-semibold">0%</span> versus mês anterior
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Categorias com layout corrigido */}
            {topCategories.length > 0 && (
              <div className="space-y-3">
                <div className="text-sm font-semibold text-slate-700">Gastos por categoria</div>
                <div className="space-y-2">
                  {topCategories.map((cat, index) => (
                    <div 
                      key={cat.id} 
                      className={`${getCategoryBg(index)} rounded-lg p-3`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium text-slate-800 truncate min-w-0">{cat.name}</span>
                        <span className="font-bold text-slate-800 whitespace-nowrap">{formatBRL(cat.spent)}</span>
                      </div>
                      <div className="mt-2 h-2 bg-white/50 rounded-full overflow-hidden">
                        <div 
                          className={`h-full rounded-full ${getCategoryBarColor(index)}`}
                          style={{ width: `${Math.min(cat.percentage, 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Rodapé com ação de exclusão discreta */}
          {onDeleteRecord && (
            <div className="pt-4 mt-4 border-t border-border flex justify-end">
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-md transition-colors"
              >
                <Trash2 className="h-4 w-4" />
                Excluir este mês
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal de confirmação de exclusão */}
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