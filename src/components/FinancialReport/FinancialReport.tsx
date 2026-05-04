import { formatBRL } from '../../utils/formatting/formatCurrency';
import type { CategoryReport, ShoppingStats } from '../../types';

interface FinancialReportProps {
  stats: ShoppingStats;
  categoryReports: CategoryReport[];
}

export default function FinancialReport({ stats, categoryReports }: FinancialReportProps) {
  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Relatório Financeiro</h2>
        <p className="text-sm text-muted-foreground">
          Visão geral do que já foi gasto até agora.
        </p>
      </header>

      {/* Total gasto real — única métrica em destaque */}
      <div className="grid grid-cols-1 gap-3">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Total Gasto Real
          </div>
          <div className="mt-1 text-2xl font-bold">{formatBRL(stats.spent)}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {stats.bought} {stats.bought === 1 ? 'item comprado' : 'itens comprados'}
          </div>
        </div>
      </div>

      {/* Resumo por Categoria */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide px-1">
          Resumo por Categoria
        </h3>

        {categoryReports.length === 0 ? (
          <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
            Sem itens na lista — adicione algo para ver o resumo.
          </div>
        ) : (
          <ul className="space-y-2">
            {categoryReports.map((r) => (
              <li
                key={r.categoryId}
                className="rounded-xl border bg-card p-4 shadow-sm flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: r.color }}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <div className="font-medium truncate">{r.categoryName}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.itemCount} {r.itemCount === 1 ? 'item' : 'itens'}
                      {r.spent > 0 && ` • Gasto: ${formatBRL(r.spent)}`}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-semibold tabular-nums">
                    {formatBRL(r.spent)}
                  </div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    gasto
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
