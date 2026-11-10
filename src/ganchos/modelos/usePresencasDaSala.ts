import { useEffect, useState } from "react";
import { acompanharPresencas } from "@/servicos/persistencia/presencaNaLista";
import { calcularPresencas, type SinalDePresenca } from "@/servicos/salas/presencaNaLista";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

const PRESENCAS_VAZIAS: ReadonlySet<string> = new Set<string>();

export function usePresencasDaSala(idDaSala: string, estaOnline: boolean): ReadonlySet<string> {
  const [consulta, definirConsulta] = useState<{ idDaSala: string; uids: ReadonlySet<string> }>();

  useEffect(() => {
    if (!estaOnline) {
      definirConsulta(undefined);
      return;
    }

    let ativa = true;
    let temporizador: number | undefined;
    function receber(sinais: SinalDePresenca[]): void {
      if (!ativa) return;
      window.clearTimeout(temporizador);
      const agora = Date.now();
      const { uids, proximaExpiracao } = calcularPresencas(sinais, agora);
      definirConsulta((anterior) => anterior?.idDaSala === idDaSala &&
        anterior.uids.size === uids.size && [...uids].every((uid) => anterior.uids.has(uid))
        ? anterior : { idDaSala, uids });
      if (Number.isFinite(proximaExpiracao)) {
        temporizador = window.setTimeout(() => receber(sinais), proximaExpiracao - agora);
      }
    }
    function falhar(erro: unknown): void {
      registrarDegradacao({ modulo: "PresencaNaLista", mensagem: "Não foi possível consultar a presença na sala.", causa: erro });
      receber([]);
    }
    try {
      const parar = acompanharPresencas(idDaSala, receber, falhar);
      return () => {
        ativa = false;
        window.clearTimeout(temporizador);
        parar();
      };
    } catch (erro) {
      falhar(erro);
    }
  }, [idDaSala, estaOnline]);

  return estaOnline && consulta?.idDaSala === idDaSala ? consulta.uids : PRESENCAS_VAZIAS;
}
