import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import type { RelatorioDeCategoria, EstatisticasDaLista } from '@/tipos';
import styles from './RelatorioFinanceiro.module.css';

interface PropsDoRelatorioFinanceiro {
  stats: EstatisticasDaLista;
  relatoriosPorCategoria: RelatorioDeCategoria[];
}

export default function RelatorioFinanceiro({ stats, relatoriosPorCategoria }: PropsDoRelatorioFinanceiro) {
  return (
    <section className={styles.section}>
      <div className={styles.highlightCard}>
        <span className={styles.highlightLabel}>Total Gasto Real</span>
        <span className={styles.highlightValue}>{formatarMoeda(stats.spent)}</span>
        <span className={styles.highlightMeta}>
          {stats.bought} {stats.bought === 1 ? 'item comprado' : 'itens comprados'}
        </span>
      </div>

      <div className={styles.categorySection}>
        <h3 className={styles.sectionTitle}>Resumo por Categoria</h3>

        {relatoriosPorCategoria.length === 0 ? (
          <div className={styles.emptyState}>
            Sem itens na lista — adicione algo para ver o resumo.
          </div>
        ) : (
          <ul className={styles.categoryList}>
            {relatoriosPorCategoria.map((r) => (
              <li key={r.categoryId} className={styles.categoryItem}>
                <div className={styles.categoryLeft}>
                  <span
                    className={styles.categoryDot}
                    style={{ backgroundColor: r.color }}
                    aria-hidden
                  />
                  <div className={styles.categoryInfo}>
                    <span className={styles.categoryName}>{r.categoryName}</span>
                    <span className={styles.categoryMeta}>
                      {r.itemCount} {r.itemCount === 1 ? 'item' : 'itens'}
                      {r.spent > 0 && ` • Gasto: ${formatarMoeda(r.spent)}`}
                    </span>
                  </div>
                </div>
                <div className={styles.categoryRight}>
                  <span className={styles.categorySpend}>{formatarMoeda(r.spent)}</span>
                  <span className={styles.categorySpendLabel}>gasto</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}