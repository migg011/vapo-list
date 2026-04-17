import styles from './Header.module.css';
import { formatMonth } from '../../utils/dateUtils';

export default function Header({ stats }) {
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
      <div className={styles.progressWrap}>
        <div
          className={styles.progressFill}
          style={{ width: `${stats.progress * 100}%` }}
        />
      </div>
    </header>
  );
}
