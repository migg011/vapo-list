import { Menu } from 'lucide-react';
import styles from './Header.module.css';
import type { ShoppingStats } from '@/types';
import type { useListaDeCompras } from '@/ganchos/nucleo/useListaDeCompras';
import HeaderActions from '../HeaderActions/HeaderActions';
import SyncIndicator from '../SyncIndicator/SyncIndicator';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  list: ReturnType<typeof useListaDeCompras>;
}

export default function Header({ onMenuClick, list }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.glow} aria-hidden />
      <div className={styles.topRow}>
        <div className={styles.brand}>
          <h1 className={styles.title}>
            Vapo<span className={styles.titleAccent}>List</span>
          </h1>
        </div>
        <div className={styles.iconBar}>
          {list && <HeaderActions list={list} />}
          <SyncIndicator />
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Abrir menu"
            className={styles.iconBtn}
          >
            <Menu className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </header>
  );
}
