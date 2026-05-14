import { useCallback, useState } from "react";
import { storage } from "../utils/storage";

export function useDisplayName() {
  const [displayName, setDisplayNameState] = useState<string | null>(
    () => storage.get<string | null>("shopping:displayName", null),
  );

  const setDisplayName = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    storage.set("shopping:displayName", trimmed);
    setDisplayNameState(trimmed);
  }, []);

  const clearDisplayName = useCallback(() => {
    storage.remove("shopping:displayName");
    setDisplayNameState(null);
  }, []);

  return { displayName, setDisplayName, clearDisplayName };
}
