import { useMemo, memo, useState } from 'react';
import { TrendingUp, TrendingDown, BarChart3, Wallet, Package, X, Trash2, AlertTriangle, Download } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import type { RegistroDoHistorico } from '@/tipos';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/componentes/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/componentes/ui/alert-dialog';

interface PropsDoModalDeDetalheDoMes {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: RegistroDoHistorico | null;
  previousRecord?: RegistroDoHistorico | null;
  onDeleteRecord?: (id: string) => void;
}

function MonthDetailModalComponent({
  open,
  onOpenChange,
  record,
  previousRecord,
  onDeleteRecord,
}: PropsDoModalDeDetalheDoMes) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const { showToast } = useAvisoSuperior();

  async function exportarRegistro(): Promise<void> {
    if (!record) return;
    try {
      const { exportarHistoricoEmPdf } = await import('@/servicos/analises/exportacao');
      exportarHistoricoEmPdf(record, []);
    } catch (erro) {
      registrarDegradacao({ modulo: "ModalDeDetalheDoMes", mensagem: "Falha ao exportar o histórico em PDF.", causa: erro });
      showToast("Não foi possível exportar o PDF.", "erro");
    }
  }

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
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto p-6 sm:p-7 [&>button:last-child]:hidden">
          <button
            onClick={() => onOpenChange(false)}
            className="absolute right-4 top-4 w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-800/60 flex items-center justify-center transition-colors z-10"
          >
            <X className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </button>

          <DialogHeader className="pb-5 border-b border-border pr-12">
            <DialogTitle className="text-xl font-semibold tracking-tight flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40">
                <BarChart3 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              </div>
              Resumo do mês de {record.monthName}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6 pt-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
                <div className="h-1 bg-blue-500" />
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-blue-500 shrink-0" />
                    <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Projetado</span>
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-foreground leading-none">
                    {formatarMoeda(record.totalProjected)}
                  </div>
                </div>
              </div>

              <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
                <div className="h-1 bg-emerald-500" />
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-5 w-5 text-emerald-500 shrink-0" />
                    <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Total Gasto</span>
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400 leading-none">
                    {formatarMoeda(record.totalSpent)}
                  </div>
                </div>
              </div>

              <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
                <div className="h-1 bg-purple-500" />
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Package className="h-5 w-5 text-purple-500 shrink-0" />
                    <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Itens</span>
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-foreground leading-none">
                    {record.itemsCount}
                  </div>
                </div>
              </div>
            </div>

            {Boolean(record.notasFiscais?.length) && (
              <section className="space-y-2">
                <h3 className="text-sm font-bold text-foreground">Notas fiscais registradas</h3>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {record.notasFiscais?.map((nota) => (
                    <li key={nota.chaveDeAcesso}>
                      NFC-e final {nota.chaveDeAcesso.slice(-6)} · {nota.quantidadeDeItens} {nota.quantidadeDeItens === 1 ? "item" : "itens"} · {formatarMoeda(nota.total)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {comparison && (
              <div className="flex items-center gap-4 px-5 py-4 bg-muted/50 rounded-lg border border-border">
                {comparison.direction === 'up' && (
                  <>
                    <div className="p-1.5 rounded-full bg-red-100 dark:bg-red-900/30 shrink-0">
                      <TrendingUp className="h-4 w-4 text-red-600 dark:text-red-400" />
                    </div>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-semibold text-red-600 dark:text-red-400">+{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                    </span>
                  </>
                )}
                {comparison.direction === 'down' && (
                  <>
                    <div className="p-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 shrink-0">
                      <TrendingDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                    </span>
                  </>
                )}
                {comparison.direction === 'same' && (
                  <>
                    <div className="p-1.5 rounded-full bg-muted shrink-0">
                      <TrendingDown className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-semibold">0%</span> versus mês anterior
                    </span>
                  </>
                )}
              </div>
            )}

            {topCategories.length > 0 && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold tracking-wide text-foreground">Gastos por categoria</h3>
                <div className="space-y-2.5">
                  {topCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="bg-card rounded-xl border border-border p-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-semibold text-foreground truncate min-w-0 text-sm">
                          {cat.name}
                        </span>
                        <span className="font-extrabold text-foreground whitespace-nowrap tabular-nums text-sm">
                          {formatarMoeda(cat.spent)}
                        </span>
                      </div>
                      <div className="mt-3 h-2.5 bg-muted rounded-full overflow-hidden">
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

          <div className="pt-5 mt-6 border-t border-border flex items-center justify-between">
            <button
              type="button"
              onClick={() => void exportarRegistro()}
              className="flex items-center gap-2 px-3 py-1.5 text-sm text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded-md transition-colors"
            >
              <Download className="h-4 w-4" />
              Exportar PDF
            </button>
            {onDeleteRecord && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors ml-auto"
              >
                <Trash2 className="h-4 w-4" />
                Excluir este mês
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-red-100 dark:bg-red-900/40">
                <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <AlertDialogTitle>Excluir histórico?</AlertDialogTitle>
            </div>
          </AlertDialogHeader>
          <AlertDialogDescription className="text-muted-foreground">
            O histórico de <span className="font-semibold text-foreground">{record?.monthName}</span> será removido permanentemente.
            Todos os dados financeiros, categorias e informações relacionadas a este mês serão perdidos.
          </AlertDialogDescription>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel className="px-4 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg">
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

export const ModalDeDetalheDoMes = memo(MonthDetailModalComponent, (prevProps, nextProps) => {
  return (
    prevProps.open === nextProps.open &&
    prevProps.record?.id === nextProps.record?.id &&
    prevProps.previousRecord?.id === nextProps.previousRecord?.id
  );
});
