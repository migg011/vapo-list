import { useState, useCallback, useRef, useMemo } from "react";
import { fetchHistoryWindow } from "@/services/analytics/fetchHistoryWindow";
import { getRecurrentItems, type SuggestedItem } from "@/services/analytics/getRecurrentItems";

interface UseRecurringItemsResult {
  suggestedItems: SuggestedItem[];
  isLoading: boolean;
  error: string | null;
  activate: () => void;
}

export function useRecurringItems(
  roomId: string | null | undefined,
  monthsToWindow = 6,
): UseRecurringItemsResult {
  const [items, setItems] = useState<SuggestedItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activatedRef = useRef(false);
  const loadingRef = useRef(false);

  const activate = useCallback(() => {
    if (activatedRef.current || loadingRef.current || !roomId) return;
    loadingRef.current = true;
    activatedRef.current = true;
    setIsLoading(true);
    setError(null);

    fetchHistoryWindow(roomId, monthsToWindow)
      .then((rawItems) => {
        const suggested = getRecurrentItems(rawItems);
        setItems(suggested);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : "Erro ao carregar sugestões";
        setError(message);
        setIsLoading(false);
      })
      .finally(() => {
        loadingRef.current = false;
      });
  }, [roomId, monthsToWindow]);

  const suggestedItems = useMemo(() => items, [items]);

  return { suggestedItems, isLoading, error, activate };
}
