import styles from './Modal.module.css';

export default function Modal({ open, onClose, icon, title, children, actions }) {
  return (
    <div
      className={`${styles.overlay} ${open ? styles.open : ''}`}
      onClick={onClose}
      aria-hidden={!open}
    >
      <div
        className={styles.sheet}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className={styles.handle} />
        {icon && <div className={styles.icon}>{icon}</div>}
        {title && <h2 className={styles.title}>{title}</h2>}
        {children && <div className={styles.body}>{children}</div>}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}

Modal.Button = function ModalButton({ variant = 'cancel', children, ...rest }) {
  return (
    <button className={`${styles.btn} ${styles[variant]}`} {...rest}>
      {children}
    </button>
  );
};

Modal.Input = function ModalInput(props) {
  return <input className={styles.input} {...props} />;
};
