import { useEffect } from "react";
import { publicarPresenca, retirarPresenca, type SessaoDePresenca } from "@/servicos/persistencia/presencaNaLista";
import { INTERVALO_DO_SINAL_MS } from "@/servicos/salas/presencaNaLista";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

interface EpisodioEmPrimeiroPlano {
  sessao: SessaoDePresenca;
  publicando: boolean;
  publicado: boolean;
  temporizador?: number;
}

export function usePresencaNaLista(idDaSala: string | null, uid: string | null, podePublicar: boolean): void {
  useEffect(() => {
    if (!idDaSala || !uid || !podePublicar) return;

    const raiz = document.getElementById("root");
    let episodio: EpisodioEmPrimeiroPlano | null = null;
    let suspensa = false;

    function telaEstaEmPrimeiroPlano(): boolean {
      return !suspensa && navigator.onLine && document.visibilityState === "visible" &&
        document.hasFocus() && raiz?.getAttribute("aria-hidden") !== "true";
    }

    function limparSinal(atual: EpisodioEmPrimeiroPlano): void {
      if (!atual.publicado) return;
      void retirarPresenca(atual.sessao).catch((erro) => {
        registrarDegradacao({ modulo: "PresencaNaLista", mensagem: "O sinal de presença vai expirar.", causa: erro });
      });
    }

    function parar(): void {
      const anterior = episodio;
      episodio = null;
      if (!anterior) return;
      window.clearTimeout(anterior.temporizador);
      if (!anterior.publicando) limparSinal(anterior);
    }

    async function renovar(atual: EpisodioEmPrimeiroPlano): Promise<void> {
      const continuaAtiva = () => episodio === atual && telaEstaEmPrimeiroPlano();
      if (!continuaAtiva()) {
        if (episodio === atual) parar();
        return;
      }

      atual.publicando = true;
      try {
        const confirmou = await publicarPresenca(atual.sessao, continuaAtiva);
        atual.publicado ||= confirmou;
      } catch (erro) {
        registrarDegradacao({ modulo: "PresencaNaLista", mensagem: "Falha ao renovar o sinal de presença.", causa: erro });
      } finally {
        atual.publicando = false;
        if (continuaAtiva()) {
          atual.temporizador = window.setTimeout(() => void renovar(atual), INTERVALO_DO_SINAL_MS);
        } else if (episodio === atual) {
          parar();
        } else {
          limparSinal(atual);
        }
      }
    }

    function atualizar(): void {
      if (!telaEstaEmPrimeiroPlano()) {
        parar();
      } else if (!episodio && idDaSala && uid) {
        episodio = {
          sessao: { idDaSala, uid, idDaSessao: crypto.randomUUID() },
          publicando: false, publicado: false,
        };
        void renovar(episodio);
      }
    }

    function suspender(): void {
      suspensa = true;
      parar();
    }

    function reabrir(): void {
      suspensa = false;
      atualizar();
    }

    const observarSobreposicao = new MutationObserver(atualizar);
    if (raiz) observarSobreposicao.observe(raiz, { attributes: true, attributeFilter: ["aria-hidden"] });
    document.addEventListener("visibilitychange", atualizar);
    window.addEventListener("focus", atualizar);
    window.addEventListener("blur", parar);
    window.addEventListener("pagehide", suspender);
    window.addEventListener("pageshow", reabrir);
    atualizar();

    return () => {
      parar();
      observarSobreposicao.disconnect();
      document.removeEventListener("visibilitychange", atualizar);
      window.removeEventListener("focus", atualizar);
      window.removeEventListener("blur", parar);
      window.removeEventListener("pagehide", suspender);
      window.removeEventListener("pageshow", reabrir);
    };
  }, [idDaSala, uid, podePublicar]);
}
