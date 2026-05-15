import styles from "./BottomBar.module.css";

interface BottomBarProps {
  onReset: () => void;
  onClearAll: () => void;
}

export default function BottomBar({ onReset, onClearAll }: BottomBarProps) {
  return (
    <nav className={styles.bar}>
      <div className={styles.row}>
        <button type="button" className={styles.resetBtn} onClick={onReset}>
          Desmarcar todos os itens
        </button>
        <button type="button" className={styles.clearBtn} onClick={onClearAll}>
          Excluir todos os itens
        </button>
      </div>
    </nav>
  );
}
