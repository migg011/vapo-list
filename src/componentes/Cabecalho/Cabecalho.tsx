import { Menu } from 'lucide-react';
import styles from '@/componentes/Cabecalho/Cabecalho.module.css';
import type { EstatisticasDaLista } from '@/tipos';
import type { useListaDeCompras } from '@/ganchos/nucleo/useListaDeCompras';
import AcoesDoCabecalho from '@/componentes/AcoesDoCabecalho/AcoesDoCabecalho';
import IndicadorDeSincronizacao from '@/componentes/IndicadorDeSincronizacao/IndicadorDeSincronizacao';

interface PropsDoCabecalho {
  stats: EstatisticasDaLista;
  onMenuClick: () => void;
  list: ReturnType<typeof useListaDeCompras>;
}

export default function Cabecalho({ onMenuClick, list }: PropsDoCabecalho) {
  return (
    <header className={styles.header}>
      <div className={styles.glow} aria-hidden />
      <div className={styles.topRow}>
        <div className={styles.brand}>
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Abrir menu"
            aria-haspopup="dialog"
            className={styles.iconBtn}
          >
            <Menu className="h-[18px] w-[18px]" />
          </button>
          <h1 className={styles.title}>
            Vapo<span className={styles.titleAccent}>List</span>
          </h1>
        </div>
        <div className={styles.iconBar}>
          {list && <AcoesDoCabecalho list={list} />}
          <IndicadorDeSincronizacao />
        </div>
      </div>
    </header>
  );
}
