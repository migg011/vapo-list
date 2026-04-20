import { Calendar, Trophy } from 'lucide-react';
import { formatBRL } from '../../utils/formatCurrency';
import type { HistoryRecord } from '../../types';

interface HistoryViewProps {
  history: HistoryRecord[];
  onFinalizeCurrentMonth: () => void;
  onRemoveRecord: (id: string) => void;
}

export default function HistoryView({
  history,
  onFinalizeCurrentMonth,
  onRemoveRecord,
}: HistoryViewProps) {
  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Histórico Mensal</h2>
        <p className="text-sm text-muted-foreground">
          Linha do tempo dos meses já finalizados.
        </p>
      </header>

      <button
        type="button"
        onClick={onFinalizeCurrentMonth}
        className="w-full rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:opacity-90 transition-opacity text-sm font-medium"
      >
        <Calendar className="h-4 w-4" />
        Finalizar mês atual
      </button>

      {history.length === 0 ? (
        <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          Nenhum mês finalizado ainda. Use "Finalizar mês atual" para registrar o primeiro.
        </div>
      ) : (
        <ol className="relative border-l-2 border-emerald-200 ml-3 space-y-4 pl-5">
          {history.map((rec) => (
            <li key={rec.id} className="relative">
              <span className="absolute -left-[27px] top-2 h-3 w-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
              <article className="rounded-xl border bg-card p-4 shadow-sm">
                <header className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      {rec.id}
                    </div>
                    <div className="font-semibold text-base capitalize truncate">
                      {rec.monthName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold tabular-nums text-emerald-700">
                      {formatBRL(rec.totalSpent)}
                    </div>
                    <div className="text-[10px] uppercase text-muted-foreground tracking-wide">
                      gasto
                    </div>
                  </div>
                </header>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {rec.topCategoryName ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-xs font-medium border border-emerald-200">
                      <Trophy className="h-3 w-3" />
                      Maior gasto: {rec.topCategoryName}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Sem categoria de destaque</span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {rec.itemsCount} {rec.itemsCount === 1 ? 'item' : 'itens'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Estimado: {formatBRL(rec.totalProjected)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveRecord(rec.id)}
                  className="mt-3 text-xs text-destructive hover:underline"
                >
                  Remover registro
                </button>
              </article>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}