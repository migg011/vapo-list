import { useEffect } from "react";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { aoMudarDeConexao, obterEstadoDaConexao } from "@/servicos/foraLinha/conexao";
import type { EstadoDaConexao } from "@/servicos/foraLinha/tipos";

const AVISO_DE_CONEXAO_PERDIDA = "Conexão perdida. Tentando reconectar...";
const AVISO_DE_CONEXAO_RESTAURADA = "Conexão restaurada";
const DURACAO_DO_AVISO_DE_CONEXAO_PERDIDA = 4000;
const DURACAO_DO_AVISO_DE_CONEXAO_RESTAURADA = 2000;

/**
 * Emite os avisos de conexão a partir da fonte do domínio. Existe uma instância
 * só (o agregado da lista), para uma transição de rede não gerar dois toasts.
 */
export function useAvisosDeConexao(): void {
  const { showToast } = useAvisoSuperior();

  useEffect(() => {
    let estavaOnline = obterEstadoDaConexao().estaOnline;

    return aoMudarDeConexao((estado: EstadoDaConexao) => {
      if (estado.estaOnline === estavaOnline) return;
      estavaOnline = estado.estaOnline;

      if (estado.estaOnline) {
        showToast(
          AVISO_DE_CONEXAO_RESTAURADA,
          "sucesso",
          DURACAO_DO_AVISO_DE_CONEXAO_RESTAURADA,
        );
      } else {
        showToast(AVISO_DE_CONEXAO_PERDIDA, "erro", DURACAO_DO_AVISO_DE_CONEXAO_PERDIDA);
      }
    });
  }, [showToast]);
}
