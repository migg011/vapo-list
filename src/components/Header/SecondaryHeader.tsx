import { ArrowLeft, Menu } from 'lucide-react';
import styles from './Header.module.css';

interface SecondaryHeaderProps {
  title: string;
  onBack: () => void;
  onMenuClick: () => void;
}

/**
 * Header reutilizável para telas secundárias (Report, History, Year, Settings)
 * Exibe título, botão "Voltar" e menu
 */
export default function SecondaryHeader({ title, onBack, onMenuClick }: SecondaryHeaderProps) {
  return (
    <header
      className={`${styles.header} ${styles.headerBarGradient}`}
    >
      <div className={styles.headerTop}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            onClick={onBack}
            title="Voltar para lista"
            aria-label="Voltar"
            className={styles.menuButton}
            style={{ minWidth: 36, minHeight: 36 }}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className={styles.title} style={{ margin: 0 }}>{title}</h1>
        </div>
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Abrir menu de navegação"
          className={styles.menuButton}
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}
