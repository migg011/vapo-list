import { memo } from 'react';
import { Cloud, CloudOff, Loader2 } from 'lucide-react';
import { useStatusDaSincronizacao } from '@/ganchos/ui/useStatusDeSincronizacao';
import styles from '@/componentes/IndicadorDeSincronizacao/IndicadorDeSincronizacao.module.css';

function SyncIndicatorInner() {
  const { state, pendingCount } = useStatusDaSincronizacao();

  if (state === 'synced') {
    return (
      <div className={styles.wrapper} title="Sincronizado">
        <Cloud className={styles.icon} size={15} strokeWidth={1.5} />
      </div>
    );
  }

  if (state === 'syncing') {
    return (
      <div className={styles.wrapper} title="Salvando alterações...">
        <Loader2 className={`${styles.icon} ${styles.spin}`} size={15} strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <div
      className={`${styles.wrapper} ${styles.pending}`}
      title={`${pendingCount} alteração(ões) aguardando conexão`}
    >
      <CloudOff className={styles.icon} size={15} strokeWidth={1.5} />
      {pendingCount > 0 && <span className={styles.badge}>{pendingCount}</span>}
    </div>
  );
}

const IndicadorDeSincronizacao = memo(SyncIndicatorInner);
export default IndicadorDeSincronizacao;
