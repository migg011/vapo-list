import styles from './Header.module.css';
import { formatMonth } from '../../utils/dateUtils';
import { formatBRL } from '../../utils/formatCurrency';
import type { ShoppingStats } from '../../types';

interface HeaderProps {
  stats: ShoppingStats;
}

export default function Header({ stats }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <h1 className={styles.title}>🛒 Compras</h1>
        <span className={styles.month}>{formatMonth()}</span>
      </div>
      <div className={styles.statsRow}>
        <span className={styles.stat}>
          <strong>{stats.pending}</strong> faltando
        </span>
        <span className={styles.stat}>
          <strong>{stats.bought}</strong> no carrinho
        </span>
        <span className={styles.stat}>
          <strong>{stats.skip}</strong> pulando
        </span>
      </div>

      {/* Totais financeiros */}
      <div className={styles.totals}>
        <div className={styles.totalCard}>
          <span className={styles.totalLabel}>No carrinho</span>
          <span className={styles.totalValue}>{formatBRL(stats.spent)}</span>
        </div>
        <div className={styles.totalCardMuted}>
          <span className={styles.totalLabel}>Projetado</span>
          <span className={styles.totalValue}>{formatBRL(stats.projected)}</span>
        </div>
      </div>

      <div className={styles.progressWrap}>
        <div
          className={styles.progressFill}
          style={{ width: `${stats.progress * 100}%` }}
        />
      </div>
    </header>
  );
}
