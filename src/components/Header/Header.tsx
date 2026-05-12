import { Menu, Zap, Cloud, CloudOff } from 'lucide-react';
import styles from './Header.module.css';
import { formatBRL } from '../../utils/formatting/formatCurrency';
import type { ShoppingStats } from '../../types';
import type { useShoppingList } from '@/hooks/useShoppingList';

import HeaderActions from '../HeaderActions/HeaderActions';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  list: ReturnType<typeof useShoppingList>;
}

export default function Header({ stats, onMenuClick, list }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.glow} aria-hidden />

      <div className={styles.topRow}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden>
            <Zap className="h-[16px] w-[16px]" strokeWidth={2.5} />
          </span>
          <h1 className={styles.title}>
            Vapo<span className={styles.titleAccent}>List</span>
          </h1>
          {list && (
            <span className={styles.syncIndicator} title={list.isLocalMode ? 'Modo local' : 'Sincronizado'}>
              {list.isLocalMode
                ? <CloudOff className="h-[14px] w-[14px] text-white/50" />
                : <Cloud className="h-[14px] w-[14px] text-white/80" />
              }
            </span>
          )}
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

      {/* Status row — informações secundárias discretas */}
      <div className={styles.statusRow}>
        <span className={styles.statusItem}>
          {stats.pending} faltando
        </span>
        <span className={styles.statusDivider} aria-hidden />
        <span className={styles.statusItem}>
          {stats.bought} no carrinho
        </span>
        <span className={styles.statusDivider} aria-hidden />
        <span className={styles.statusItem}>
          {stats.skip} pausado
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