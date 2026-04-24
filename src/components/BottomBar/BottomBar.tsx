import styles from "./BottomBar.module.css";

interface BottomBarProps {
  onReset: () => void;
}

export default function BottomBar({ onReset }: BottomBarProps) {
  return (
    <nav className={styles.bar}>
       <button type="button" className={styles.zerar} onClick={onReset}>
         Zerar Lista Manualmente
       </button>
    </nav>
  );
}
