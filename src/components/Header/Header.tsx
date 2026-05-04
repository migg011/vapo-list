import { Menu, Zap } from 'lucide-react';
import styles from './Header.module.css';
import { formatBRL } from '../../utils/formatting/formatCurrency';
import type { ShoppingStats } from '../../types';

import HeaderActions from '../HeaderActions/HeaderActions';
import { useShoppingList } from '../../hooks/useShoppingList';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  /** Hook do shopping list, opcional para renderizar ações adicionais */
  list?: ReturnType<typeof useShoppingList>;
}

export default function Header({ stats, onMenuClick, list }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.headerTop}>
        <div className={styles.titleSection}>
          <span className={styles.brandMark} aria-hidden>
            <Zap className="h-[18px] w-[18px]" strokeWidth={2.5} />
          </span>
          <h1 className={styles.title}>
            Vapo<span className={styles.titleAccent}>List</span>
          </h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {/* Botões de ação: voz + compartilhamento */}
          {list && <HeaderActions list={list} />}
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Abrir menu de navegação"
            className={styles.menuButton}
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
          <span className={styles.totalLabel}>No carrinho</span>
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
