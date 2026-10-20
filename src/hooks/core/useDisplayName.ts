import { useCallback, useState } from "react";
import { armazenamento } from "@/utilitarios/armazenamento";

export function useDisplayName() {
  const [displayName, setDisplayNameState] = useState<string | null>(
    () => armazenamento.get<string | null>("shopping:displayName", null),
  );

  const setDisplayName = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    armazenamento.set("shopping:displayName", trimmed);
    setDisplayNameState(trimmed);
  }, []);

  const clearDisplayName = useCallback(() => {
    armazenamento.remove("shopping:displayName");
    setDisplayNameState(null);
  }, []);

  return { displayName, setDisplayName, clearDisplayName };
}
