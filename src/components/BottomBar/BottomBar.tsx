import styles from "./BottomBar.module.css";

interface BottomBarProps {
  onReset: () => void;
  onResetPreferences?: () => void;
}

export default function BottomBar({ onReset, onResetPreferences }: BottomBarProps) {
  return (
    <nav className={styles.bar}>
       <button type="button" className={styles.zerar} onClick={onReset}>
         Zerar Lista Manualmente
       </button>
       {onResetPreferences && (
         <div className={styles.footer}>
           <button type="button" onClick={onResetPreferences}>
             Resetar categorias aprendidas
           </button>
         </div>
       )}
    </nav>
  );
}
