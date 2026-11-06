import { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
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
    <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={`${styles.overlay} ${styles.open}`} />
        <Dialog.Content className={`${styles.sheet} ${styles.dialogContent}`} aria-describedby={undefined}>
          <div className={styles.handle} />
          {icon && <div className={styles.icon}>{icon}</div>}
          <Dialog.Title className={title ? styles.title : 'sr-only'}>{title ?? 'Confirmação'}</Dialog.Title>
          {children && <div className={styles.body}>{children}</div>}
          {actions && <div className={styles.actions}>{actions}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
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
