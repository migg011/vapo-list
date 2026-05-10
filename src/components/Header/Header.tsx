import { Menu, Zap } from 'lucide-react';
import styles from './Header.module.css';
import { formatBRL } from '../../utils/formatting/formatCurrency';
import type { ShoppingStats } from '../../types';
import type { useShoppingList } from '@/hooks/useShoppingList';

import HeaderActions from '../HeaderActions/HeaderActions';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  list?: ReturnType<typeof useShoppingList>;
}

export default function Header({ stats, onMenuClick, list }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.glow} aria-hidden />

      <div className={styles.topRow}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden>
            <Zap className="h-[18px] w-[18px]" strokeWidth={2.75} />
          </span>
          <h1 className={styles.title}>
            Vapo<span className={styles.titleAccent}>List</span>
          </h1>
        </div>
        <div className={styles.iconBar}>
          {list && <HeaderActions list={list} />}
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Abrir menu de navegação"
            className={styles.iconBtn}
          >
            <Menu className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      {/* Status strip — leitura rápida e refinada */}
      <div className={styles.statusStrip} aria-label="Resumo da lista">
        <span className={styles.statusItem}>
          <strong>{stats.pending}</strong>
          <span>faltando</span>
        </span>
        <span className={styles.statusDivider} aria-hidden />
        <span className={styles.statusItem}>
          <strong>{stats.bought}</strong>
          <span>no carrinho</span>
        </span>
        <span className={styles.statusDivider} aria-hidden />
        <span className={styles.statusItem}>
          <strong>{stats.skip}</strong>
          <span>pausado</span>
        </span>
      </div>

      {/* Cards financeiros — estilo dashboard premium */}
      <div className={styles.totals}>
        <div className={styles.totalCard}>
          <span className={styles.totalLabel}>Projetado</span>
          <span className={styles.totalValue}>{formatBRL(stats.projected)}</span>
        </div>
        <div className={`${styles.totalCard} ${styles.totalCardActive}`}>
          <span className={styles.totalLabel}>No carrinho</span>
          <span className={styles.totalValue}>{formatBRL(stats.spent)}</span>
        </div>
      </div>

      <div className={styles.progressWrap}>
        <div
          className={styles.progressFill}
          style={{ width: `${Math.max(stats.progress * 100, 2)}%` }}
        />
      </div>
    </header>
  );
}