import styles from "./BottomBar.module.css";

export default function BottomBar({ onReset }) {
  return (
    <nav className={styles.bar}>
      <button type="button" className={styles.zerar} onClick={onReset}>
        ⚡ Zerar Lista Manualmente
      </button>
    </nav>
  );
}
