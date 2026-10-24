import { Menu, ShoppingCart } from 'lucide-react';
// O estilo do cabeçalho secundário sempre morou no css compartilhado do
// cabeçalho (pré-reforma o import era o Header.module.css irmão); o css
// próprio da pasta era órfão e foi removido na revisão.
import styles from '@/componentes/Cabecalho/Cabecalho.module.css';

interface PropsDoCabecalhoSecundario {
  title: string;
  onMenuClick: () => void;
  onCartClick: () => void;
}

export default function CabecalhoSecundario({ title, onMenuClick, onCartClick }: PropsDoCabecalhoSecundario) {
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