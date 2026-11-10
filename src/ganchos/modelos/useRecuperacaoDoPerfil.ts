import { useRef, useState } from "react";
import { ErroDeAplicacao } from "@/servicos/erros/erros";
import { buscarApelidoRecuperado } from "@/servicos/persistencia/perfilParaRecuperacao";
import { recuperarPerfilComGoogle } from "@/servicos/salas/recuperacaoDoPerfil";
import { entrarComCodigoDeTransferencia } from "@/servicos/salas/transferenciaDePerfil";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

async function obterApelido(uid: string): Promise<string | null> {
  try {
    return await buscarApelidoRecuperado(uid);
  } catch (erro) {
    registrarDegradacao({ modulo: "RecuperacaoDoPerfil", mensagem: "Perfil recuperado; falha ao consultar o apelido.", causa: erro });
    return null;
  }
}

export function useRecuperacaoDoPerfil(aoRecuperar: (apelido: string | null) => void) {
  const emCurso = useRef(false);
  const [recuperando, definirRecuperando] = useState(false);
  const [mensagem, definirMensagem] = useState("");

  async function executar(acao: typeof recuperarPerfilComGoogle): Promise<void> {
    if (emCurso.current) return;
    emCurso.current = true;
    definirRecuperando(true);
    definirMensagem("");
    try {
      const resultado = await acao();
      if (resultado.tipo === "recuperado") aoRecuperar(await obterApelido(resultado.uid));
      else definirMensagem("Recuperação cancelada. Você pode tentar novamente.");
    } catch (erro) {
      registrarDegradacao({ modulo: "RecuperacaoDoPerfil", mensagem: "Falha ao recuperar o perfil.", causa: erro });
      definirMensagem(erro instanceof ErroDeAplicacao ? erro.message : "Não foi possível recuperar o perfil.");
    } finally {
      emCurso.current = false;
      definirRecuperando(false);
    }
  }

  return {
    recuperar: () => executar(recuperarPerfilComGoogle),
    concluirPorCodigo: (codigo: string) => executar(() => entrarComCodigoDeTransferencia(codigo)),
    recuperando,
    mensagem,
  };
}
