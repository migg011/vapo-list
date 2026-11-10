import { useEffect, useState } from "react";
import { acompanharIdentidade } from "@/servicos/persistencia/identidades";
import type { Identidade } from "@/servicos/salas/identidade";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

type ConsultaDaIdentidade =
  | { tipo: "carregando" }
  | { tipo: "falha" }
  | { tipo: "carregada"; identidade: Identidade | null };

export function useIdentidade(uid: string): ConsultaDaIdentidade {
  const [resultado, definirResultado] = useState<{ uid: string; consulta: ConsultaDaIdentidade }>();
  useEffect(() => {
    let ativa = true;
    function informarFalha(erro: unknown): void {
      if (!ativa) return;
      registrarDegradacao({ modulo: "Identidade", mensagem: "Falha ao consultar perfil.", causa: erro });
      definirResultado({ uid, consulta: { tipo: "falha" } });
    }
    try {
      const parar = acompanharIdentidade(uid, (identidade) => {
        if (ativa) definirResultado({ uid, consulta: { tipo: "carregada", identidade } });
      }, informarFalha);
      return () => {
        ativa = false;
        parar();
      };
    } catch (erro) {
      informarFalha(erro);
    }
  }, [uid]);
  return resultado?.uid === uid ? resultado.consulta : { tipo: "carregando" };
}
