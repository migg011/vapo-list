import { useEffect, useState } from "react";
import { aoMudarDeConexao, obterEstadoDaConexao } from "@/servicos/foraLinha/conexao";
import type { EstadoDaConexao } from "@/servicos/foraLinha/tipos";

/**
 * Lê o estado de conexão da fonte do domínio (`foraLinha/conexao.ts`) e
 * acompanha as mudanças. É a única via de `navigator.onLine` no app: a UI não
 * mantém um rastreio paralelo.
 */
export function useEstaOnline(): boolean {
  const [estaOnline, setEstaOnline] = useState(() => obterEstadoDaConexao().estaOnline);

  useEffect(() => {
    const aplicar = (estado: EstadoDaConexao) => {
      setEstaOnline((anterior) => (anterior === estado.estaOnline ? anterior : estado.estaOnline));
    };

    aplicar(obterEstadoDaConexao());
    return aoMudarDeConexao(aplicar);
  }, []);

  return estaOnline;
}
