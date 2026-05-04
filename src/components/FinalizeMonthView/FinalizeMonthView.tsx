import { Calendar, CircleAlert as AlertCircle, CircleCheck as CheckCircle } from 'lucide-react';
import { formatBRL } from '../../utils/formatting/formatCurrency';
import type { HistoryRecord } from '../../types';

interface FinalizeMonthViewProps {
  history: HistoryRecord[];
  onFinalizeCurrentMonth: () => void;
  onRemoveRecord: (id: string) => void;
}

export default function FinalizeMonthView({
  history,
  onFinalizeCurrentMonth,
  onRemoveRecord,
}: FinalizeMonthViewProps) {
  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Finalizar Mês Atual</h2>
        <p className="text-sm text-muted-foreground">
          Registre um snapshot do mês atual para o histórico.
        </p>
      </header>

      <button
        type="button"
        onClick={onFinalizeCurrentMonth}
        className="w-full rounded-lg px-4 py-3.5 flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:opacity-90 transition-opacity text-sm font-medium shadow-sm"
      >
        <Calendar className="h-5 w-5" />
        Finalizar Mês Atual
      </button>

      <div className="rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex gap-3">
          <AlertCircle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-sm">O que acontece?</h3>
            <ul className="text-xs text-muted-foreground mt-1.5 space-y-1">
              <li>Um snapshot do mês atual é salvo no histórico</li>
              <li>Todos os itens retornam ao status "Pendente"</li>
              <li>Você pode finalizar meses passados também</li>
              <li>Histórico não pode ser desfeito, mas pode ser removido</li>
            </ul>
          </div>
        </div>
      </div>

      {history.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle className="h-4 w-4 text-emerald-600" />
            <h3 className="font-semibold text-sm">Meses Finalizados ({history.length})</h3>
          </div>
          <ol className="relative border-l-2 border-emerald-200 ml-3 space-y-4 pl-5">
            {history.map((rec) => (
              <li key={rec.id} className="relative">
                <span className="absolute -left-[27px] top-2 h-3 w-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                <article className="rounded-xl border bg-card p-3 shadow-sm">
                  <header className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">
                        {rec.id}
                      </div>
                      <div className="font-semibold text-sm capitalize">{rec.monthName}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-base font-bold tabular-nums text-emerald-700">
                        {formatBRL(rec.totalSpent)}
                      </div>
                      <div className="text-[10px] text-muted-foreground">gasto</div>
                    </div>
                  </header>
                  <div className="mt-2 text-xs text-muted-foreground space-y-0.5">
                    {rec.topCategoryName && (
                      <p>Maior gasto: {rec.topCategoryName}</p>
                    )}
                    <p>{rec.itemsCount} {rec.itemsCount === 1 ? 'item' : 'itens'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveRecord(rec.id)}
                    className="mt-2 text-xs text-destructive hover:underline"
                  >
                    Remover
                  </button>
                </article>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
