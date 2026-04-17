import styles from './EmptyState.module.css';

export default function EmptyState() {
  return (
    <div className={styles.empty}>
      <div className={styles.icon}>🛒</div>
      <div className={styles.title}>Sua lista está vazia</div>
      <div className={styles.sub}>
        Adicione itens lá em cima.
        <br />
        A categoria é detectada automaticamente!
      </div>
    </div>
  );
}
