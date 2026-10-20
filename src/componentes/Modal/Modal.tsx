import { ReactNode } from 'react';
import styles from './Modal.module.css';

interface PropsDoModal {
  open: boolean;
  onClose: () => void;
  icon?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}

export default function Modal({ open, onClose, icon, title, children, actions }: PropsDoModal) {
  return (
    <div
      className={`${styles.overlay} ${open ? styles.open : ''}`}
      onClick={onClose}
      aria-hidden={!open}
    >
      <div
        className={styles.sheet}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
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

interface PropsDoBotaoDoModal extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'cancel' | 'confirm' | 'primary' | 'destructive';
  children?: ReactNode;
}

Modal.Button = function ModalButton({ variant = 'cancel', children, ...rest }: PropsDoBotaoDoModal) {
  return (
    <button className={`${styles.btn} ${styles[variant]}`} {...rest}>
      {children}
    </button>
  );
};

type ModalInputProps = React.InputHTMLAttributes<HTMLInputElement>;

Modal.Input = function ModalInput(props: ModalInputProps) {
  return <input className={styles.input} {...props} />;
};
