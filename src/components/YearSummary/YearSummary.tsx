import { TrendingUp, Trophy, Flame } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import type { YearSummary } from '@/types';
import styles from './YearSummary.module.css';

interface YearSummaryViewProps {
  summary: YearSummary;
  onChangeYear?: (year: number) => void;
  availableYears: number[];
}

export default function YearSummaryView({
  summary,
}: YearSummaryViewProps) {
  return (
    <section className={styles.section}>
      {summary.monthCount === 0 ? (
        <div className={styles.emptyCard}>
          Nenhum mês registrado em {summary.year}. Finalize um mês no Histórico para começar.
        </div>
      ) : (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.totalCard}>
              <div className={styles.statHeader}>
                <TrendingUp className="h-4 w-4" />
                <span>Total gasto em {summary.year}</span>
              </div>
              <span className={styles.totalValue}>{formatarMoeda(summary.totalSpent)}</span>
              <span className={styles.totalMeta}>
                {summary.monthCount} {summary.monthCount === 1 ? 'mês' : 'meses'} registrado{summary.monthCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className={styles.peakCard}>
              <div className={styles.statHeader}>
                <Flame className="h-4 w-4 text-orange-500" />
                <span>Mês de pico</span>
              </div>
              {summary.peakMonth ? (
                <>
                  <span className={styles.peakMonth}>{summary.peakMonth.monthName}</span>
                  <span className={styles.peakSpend}>{formatarMoeda(summary.peakMonth.totalSpent)}</span>
                </>
              ) : (
                <span className={styles.noData}>Sem dados</span>
              )}
            </div>
          </div>

          <div className={styles.topSection}>
            <h3 className={styles.sectionTitle}>
              <Trophy className="h-4 w-4" />
              Top 3 categorias do ano
            </h3>
            {summary.topCategories.length === 0 ? (
              <div className={styles.emptyCard}>
                Nenhuma categoria com gastos registrados.
              </div>
            ) : (
              <ul className={styles.topList}>
                {summary.topCategories.map((c, idx) => (
                  <li key={c.categoryId} className={styles.topItem}>
                    <span className={styles.topRank}>#{idx + 1}</span>
                    <span
                      className={styles.topDot}
                      style={{ backgroundColor: c.color }}
                      aria-hidden
                    />
                    <span className={styles.topName}>{c.name}</span>
                    <span className={styles.topSpend}>{formatarMoeda(c.spent)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}