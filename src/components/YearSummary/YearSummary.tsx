import { TrendingUp, Trophy, Flame, Calendar } from 'lucide-react';
import { formatBRL } from '../../utils/formatCurrency';
import type { YearSummary } from '../../types';

interface YearSummaryViewProps {
  summary: YearSummary;
  onChangeYear?: (year: number) => void;
  availableYears: number[];
}

export default function YearSummaryView({
  summary,
  onChangeYear,
  availableYears,
}: YearSummaryViewProps) {
  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight">Resumo Anual</h2>
          <p className="text-sm text-muted-foreground">
            Visão geral dos gastos do ano.
          </p>
        </div>
        {availableYears.length > 0 && (
          <select
            value={summary.year}
            onChange={(e) => onChangeYear?.(Number(e.target.value))}
            className="rounded-lg border bg-background px-3 py-1.5 text-sm font-medium"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        )}
      </header>

      {summary.monthCount === 0 ? (
        <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          Nenhum mês registrado em {summary.year}. Finalize um mês no Histórico para começar.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border bg-gradient-to-br from-emerald-500 to-emerald-600 text-white p-5 shadow-md">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wider opacity-90">
                <TrendingUp className="h-4 w-4" />
                Total gasto em {summary.year}
              </div>
              <div className="mt-2 text-3xl font-bold tabular-nums">
                {formatBRL(summary.totalSpent)}
              </div>
              <div className="mt-1 text-xs opacity-80">
                {summary.monthCount} {summary.monthCount === 1 ? 'mês' : 'meses'} registrado{summary.monthCount === 1 ? '' : 's'}
              </div>
            </div>

            <div className="rounded-xl border bg-card p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
                <Flame className="h-4 w-4 text-orange-500" />
                Mês de pico
              </div>
              {summary.peakMonth ? (
                <>
                  <div className="mt-2 text-2xl font-bold capitalize">
                    {summary.peakMonth.monthName}
                  </div>
                  <div className="mt-1 text-sm text-emerald-700 font-semibold tabular-nums">
                    {formatBRL(summary.peakMonth.totalSpent)}
                  </div>
                </>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">Sem dados</div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide px-1 flex items-center gap-2">
              <Trophy className="h-4 w-4" />
              Top 3 categorias do ano
            </h3>
            {summary.topCategories.length === 0 ? (
              <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
                Nenhuma categoria com gastos registrados.
              </div>
            ) : (
              <ul className="space-y-2">
                {summary.topCategories.map((c, idx) => (
                  <li
                    key={c.categoryId}
                    className="rounded-xl border bg-card p-4 shadow-sm flex items-center gap-3"
                  >
                    <div className="text-2xl font-bold w-8 text-center text-muted-foreground tabular-nums">
                      #{idx + 1}
                    </div>
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: c.color }}
                      aria-hidden
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{c.name}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-semibold tabular-nums text-emerald-700">
                        {formatBRL(c.spent)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4" />
              Total estimado em {summary.year}
            </div>
            <div className="font-semibold tabular-nums">
              {formatBRL(summary.totalProjected)}
            </div>
          </div>
        </>
      )}
    </section>
  );
}