import { useEffect, useRef, useState } from "react";
import { ErroDeAplicacao } from "@/servicos/erros/erros";
import { acompanharBloqueios, gerenciarParticipante, type AcaoDeParticipante } from "@/servicos/persistencia/gestaoDeParticipantes";
import type { ParticipanteDaSala } from "@/servicos/persistencia/participantesDaSala";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

interface PedidoDeGestao {
  acao: AcaoDeParticipante;
  participante: ParticipanteDaSala;
}

export function useGestaoDeParticipantes(idDaSala: string, podeGerenciar: boolean) {
  const [bloqueados, definirBloqueados] = useState<ParticipanteDaSala[]>([]);
  const [falhaNaConsulta, definirFalhaNaConsulta] = useState(false);
  const [pedido, definirPedido] = useState<PedidoDeGestao | null>(null);
  const [mensagem, definirMensagem] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  const trava = useRef(false);

  useEffect(() => {
    if (!podeGerenciar) {
      definirBloqueados([]);
      return;
    }
    let ativa = true;
    definirFalhaNaConsulta(false);
    function informarFalha(erro: unknown): void {
      if (!ativa) return;
      registrarDegradacao({ modulo: "GestaoDeParticipantes", mensagem: "Falha ao consultar acessos removidos.", causa: erro });
      definirFalhaNaConsulta(true);
    }
    try {
      const parar = acompanharBloqueios(idDaSala, (participantes) => {
        if (ativa) definirBloqueados(participantes);
      }, informarFalha);
      return () => {
        ativa = false;
        parar();
      };
    } catch (erro) {
      informarFalha(erro);
    }
  }, [idDaSala, podeGerenciar]);

  function selecionar(proximo: PedidoDeGestao | null): void {
    if (trava.current) return;
    definirMensagem("");
    definirPedido(proximo);
  }

  async function confirmar(): Promise<void> {
    if (trava.current || !pedido || !podeGerenciar) return;
    trava.current = true;
    definirOcupado(true);
    definirMensagem("");
    try {
      await gerenciarParticipante({ idDaSala, idDaPessoa: pedido.participante.id, acao: pedido.acao });
      definirPedido(null);
    } catch (erro) {
      registrarDegradacao({ modulo: "GestaoDeParticipantes", mensagem: "Falha ao aplicar mudança de acesso.", causa: erro });
      definirMensagem(erro instanceof ErroDeAplicacao ? erro.message : "Não foi possível aplicar a mudança.");
    } finally {
      trava.current = false;
      definirOcupado(false);
    }
  }

  return { bloqueados, falhaNaConsulta, pedido, mensagem, ocupado, selecionar, confirmar };
}
