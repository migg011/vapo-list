import { useCallback, useRef, useState } from 'react';

export function useToast(duration = 1800) {
  const [toast, setToast] = useState<string>('');
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback(
    (msg: string) => {
      setToast(msg);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setToast(''), duration);
    },
    [duration],
  );

  return { toast, showToast };
}
