import { Menu, ShoppingCart } from 'lucide-react';
import styles from './Header.module.css';

interface SecondaryHeaderProps {
  title: string;
  onMenuClick: () => void;
  onCartClick: () => void;
}

export default function SecondaryHeader({ title, onMenuClick, onCartClick }: SecondaryHeaderProps) {
  return (
    <header className={styles.secondaryHeader}>
      <div className={styles.secondaryHeaderRow}>
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Voltar ao menu"
          className={styles.menuButton}
        >
          <Menu className="h-5 w-5" />
        </button>

        <h1 className={styles.titleSecondary}>{title}</h1>

        <button
          type="button"
          onClick={onCartClick}
          aria-label="Retornar à lista principal"
          className={styles.menuButton}
        >
          <ShoppingCart className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}