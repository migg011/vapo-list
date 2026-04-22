import { Menu } from 'lucide-react';
import styles from './Header.module.css';
import { formatBRL } from '../../utils/formatCurrency';
import type { ShoppingStats } from '../../types';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  /** Mantidos por compatibilidade com chamadas existentes; não renderizados aqui. */
  listId?: string;
  onCopyCode?: () => void;
  onLeaveList?: () => void;
}

export default function Header({ stats, onMenuClick }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.headerTop}>
        <div className={styles.titleSection}>
          <h1 className={styles.title}>Lista de Compras</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Abrir menu de navegação"
            className={styles.menuButton}
            style={{ color: 'rgb(5, 150, 105)' }}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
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

      {/* Totais financeiros — Projetado à esquerda, Carrinho 🛒 à direita */}
      <div className={styles.totals}>
        <div className={styles.totalCardMuted}>
          <span className={styles.totalLabel}>Projetado</span>
          <span className={styles.totalValue}>{formatBRL(stats.projected)}</span>
        </div>
        <div className={styles.totalCard}>
          <span className={styles.totalLabel}>🛒 No carrinho</span>
          <span className={styles.totalValue}>{formatBRL(stats.spent)}</span>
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
