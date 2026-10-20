import { useCallback, useState } from "react";
import { armazenamento } from "@/utilitarios/armazenamento";

export function useNomeDeExibicao() {
  const [nomeDeExibicao, setNomeDeExibicao] = useState<string | null>(
    () => armazenamento.get<string | null>("shopping:displayName", null),
  );

  const definirNomeDeExibicao = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    armazenamento.set("shopping:displayName", trimmed);
    setNomeDeExibicao(trimmed);
  }, []);


  return { nomeDeExibicao, definirNomeDeExibicao };
}
