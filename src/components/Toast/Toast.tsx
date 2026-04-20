import { forwardRef } from 'react';
import styles from './Toast.module.css';

interface ToastProps {
  message?: string | null;
}

const Toast = forwardRef<HTMLDivElement, ToastProps>(({ message }, ref) => {
  return (
    <div ref={ref} className={`${styles.toast} ${message ? styles.visible : ''}`}>{message}</div>
  );
});

Toast.displayName = 'Toast';

export default Toast;
