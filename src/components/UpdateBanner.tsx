import { RotateCw, X } from 'lucide-react';
import styles from './UpdateBanner.module.css';

interface UpdateBannerProps {
  onUpdate: () => void;
  onDismiss: () => void;
}

export function UpdateBanner({ onUpdate, onDismiss }: UpdateBannerProps) {
  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <span className={styles.text}>Nova versão disponível</span>
        <div className={styles.actions}>
          <button className={styles.updateBtn} onClick={onUpdate}>
            <RotateCw />
            Atualizar
          </button>
          <button className={styles.dismissBtn} onClick={onDismiss} aria-label="Fechar">
            <X />
          </button>
        </div>
      </div>
    </div>
  );
}
