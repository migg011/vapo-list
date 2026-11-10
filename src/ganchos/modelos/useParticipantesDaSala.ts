import { useEffect, useState } from "react";
import { acompanharParticipantesDaSala, type ParticipanteDaSala } from "@/servicos/persistencia/participantesDaSala";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

type ConsultaDosParticipantes =
  | { tipo: "carregando" }
  | { tipo: "carregada"; participantes: ParticipanteDaSala[] }
  | { tipo: "falha" };

export function useParticipantesDaSala(idDaSala: string): {
  consulta: ConsultaDosParticipantes;
  tentarNovamente: () => void;
} {
  const [tentativa, definirTentativa] = useState(0);
  const [consulta, definirConsulta] = useState<ConsultaDosParticipantes>({ tipo: "carregando" });

  useEffect(() => {
    let ativa = true;
    function informarFalha(erro: unknown): void {
      if (!ativa) return;
      registrarDegradacao({ modulo: "ParticipantesDaSala", mensagem: "Falha ao consultar participantes.", causa: erro });
      definirConsulta({ tipo: "falha" });
    }

    try {
      const parar = acompanharParticipantesDaSala(idDaSala, (participantes) => {
        if (ativa) definirConsulta({ tipo: "carregada", participantes });
      }, informarFalha);
      return () => {
        ativa = false;
        parar();
      };
    } catch (erro) {
      informarFalha(erro);
    }
  }, [idDaSala, tentativa]);

  return {
    consulta,
    tentarNovamente: () => {
      definirConsulta({ tipo: "carregando" });
      definirTentativa((anterior) => anterior + 1);
    },
  };
}
