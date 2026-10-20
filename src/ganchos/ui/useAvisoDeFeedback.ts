import { useCallback, useRef, useState } from 'react';

/**
 * Hook simples para feedback visual com toast.
 * Fornece uma interface alternativa ao shadcn toast para casos simples.
 * 
 * @param duration - Tempo em ms antes de o toast desaparecer (padrão: 3000)
 * @returns { toast: string, showToast: (msg: string, type?: string) => void }
 */
export function useAvisoDeFeedback(duration = 3000) {
  const [toast, setToast] = useState<string>('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('info');
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
      setToast(msg);
      setToastType(type);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setToast(''), duration);
    },
    [duration],
  );

  return { toast, toastType, showToast };
}
