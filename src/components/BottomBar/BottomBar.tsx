import styles from './BottomBar.module.css';

export default function BottomBar({ onReset }) {
  return (
    <nav className={styles.bar}>
      <button type="button" className={styles.zerar} onClick={onReset}>
        ⚡ Zerar Lista Manualmente
      </button>
      <div className={styles.footer}>
        <button type="button">📤 Exportar backup</button>
        <button type="button">📥 Importar backup</button>
      </div>
    </nav>
  );
}
