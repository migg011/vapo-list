import { Menu, Copy, LogOut } from 'lucide-react';
import styles from './Header.module.css';
import { formatMonth } from '../../utils/dateUtils';
import { formatBRL } from '../../utils/formatCurrency';
import type { ShoppingStats } from '../../types';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  listId?: string;
  onCopyCode?: () => void;
  onLeaveList?: () => void;
}

export default function Header({ stats, onMenuClick, listId, onCopyCode, onLeaveList }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.headerTop}>
        <div className={styles.titleSection}>
           <h1 className={styles.title}>Lista de Compras 🛒</h1>
          <span className={styles.month}>{formatMonth()}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {listId && (
            <button
              type="button"
              onClick={onCopyCode}
              title="Copiar código da lista"
              aria-label={`Código da lista: ${listId}. Clique para copiar.`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.22)',
                color: 'white',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 1,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              {listId}
              <Copy className="h-3 w-3" />
            </button>
          )}
          {listId && onLeaveList && (
            <button
              type="button"
              onClick={onLeaveList}
              title="Sair desta lista"
              aria-label="Sair da lista"
              className={styles.menuButton}
              style={{ color: 'rgb(5, 150, 105)', minWidth: 36, minHeight: 36 }}
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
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
