import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import { verificarAcessoASala } from "@/servicos/salas/acessoASala";
import {
  carregarSalasDoPerfil,
  esquecerSalaNoPerfil,
  gravarSalaNoPerfil,
} from "@/servicos/salas/perfilDeSalas";
import {
  gravarIndiceLocal,
  lerIndiceLocal,
} from "@/servicos/salas/cacheLocalDeSalas";
import {
  ehCodigoDeSalaValido,
  normalizarCodigoDeSala,
} from "@/servicos/salas/codigoDaSala";
import {
  esquecerSala,
  mesclarIndices,
  registrarSala,
  renomearSala,
  type PapelNaSala,
  type SalaDoIndice,
} from "@/servicos/salas/indiceDeSalas";

export interface OpcoesDoIndiceDeSalas {
  usuarioId: string | null;
  idDaSalaAtiva: string | null;
}

export interface EntradaDaSalaNoIndice {
  idDaSala: string;
  /** Ausente = mantém o rótulo atual (ou usa o código na criação). */
  rotulo?: string;
  /** Ausente = mantém o papel atual (ou "participante" na criação). */
  papel?: PapelNaSala;
}

export interface GerenciadorDoIndiceDeSalas {
  salas: SalaDoIndice[];
  salasDoDono: SalaDoIndice[];
  estaCarregando: boolean;
  registrar: (entrada: EntradaDaSalaNoIndice) => void;
  renomear: (idDaSala: string, rotulo: string) => void;
  esquecer: (idDaSala: string) => void;
}

function indicesIguais(a: SalaDoIndice[], b: SalaDoIndice[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((sala, indice) => {
    const outra = b[indice];
    return (
      sala.idDaSala === outra.idDaSala &&
      sala.rotulo === outra.rotulo &&
      sala.papel === outra.papel &&
      sala.criadaEm === outra.criadaEm &&
      sala.atualizadaEm === outra.atualizadaEm
    );
  });
}

/**
 * Dono do índice PRIVADO de salas. O boot é local-first (o seletor aparece
 * antes da rede); o índice remoto entra depois, com merge LWW. A sala ativa
 * é registrada na hora e verificada em seguida — quem deixou de ter acesso
 * sai do índice sem vazar as demais salas.
 */
export function useIndiceDeSalas({
  usuarioId,
  idDaSalaAtiva,
}: OpcoesDoIndiceDeSalas): GerenciadorDoIndiceDeSalas {
  const [salas, setSalas] = useState<SalaDoIndice[]>(lerIndiceLocal);
  const [estaCarregando, setEstaCarregando] = useState(false);
  const salasRef = useRef(salas);

  const substituir = useCallback((proximas: SalaDoIndice[]) => {
    salasRef.current = proximas;
    setSalas(proximas);
    gravarIndiceLocal(proximas);
  }, []);

  const degradar = useCallback(
    (mensagem: string, causa: unknown, chave: string) => {
      registrarDegradacao({ modulo: "IndiceDeSalas", mensagem, causa, chave });
    },
    [],
  );

  const persistir = useCallback(
    (sala: SalaDoIndice) => {
      if (!usuarioId) return;
      void gravarSalaNoPerfil({ usuarioId, sala })
        .then((resultado) => {
          if (resultado.kind === "error") {
            degradar(
              "O perfil não confirmou a gravação da sala; o índice local foi mantido.",
              resultado.error,
              `indice:${sala.idDaSala}`,
            );
          }
        })
        .catch((erro: unknown) => {
          degradar(
            "Falha ao gravar a sala no índice do perfil.",
            erro,
            `indice:${sala.idDaSala}`,
          );
        });
    },
    [usuarioId, degradar],
  );

  const removerRemoto = useCallback(
    (idDaSala: string) => {
      if (!usuarioId) return;
      void esquecerSalaNoPerfil({ usuarioId, idDaSala })
        .then((resultado) => {
          if (resultado.kind === "error") {
            degradar(
              "O perfil não confirmou a remoção da sala; o índice local foi mantido.",
              resultado.error,
              `indice:${idDaSala}`,
            );
          }
        })
        .catch((erro: unknown) => {
          degradar(
            "Falha ao remover a sala do índice do perfil.",
            erro,
            `indice:${idDaSala}`,
          );
        });
    },
    [usuarioId, degradar],
  );

  const aplicar = useCallback(
    (
      transformar: (atuais: SalaDoIndice[]) => SalaDoIndice[],
    ): SalaDoIndice[] | null => {
      const atuais = salasRef.current;
      const proximas = transformar(atuais);
      if (proximas === atuais) return null;
      substituir(proximas);
      return proximas;
    },
    [substituir],
  );

  const registrar = useCallback(
    (entrada: EntradaDaSalaNoIndice) => {
      const idDaSala = normalizarCodigoDeSala(entrada.idDaSala);
      if (!ehCodigoDeSalaValido(idDaSala)) return;

      let registrada: SalaDoIndice | null = null;
      const proximas = aplicar((atuais) => {
        const resultado = registrarSala(atuais, {
          idDaSala,
          rotulo: entrada.rotulo,
          papel: entrada.papel,
          agora: Date.now(),
        });
        if (resultado !== atuais) {
          registrada = resultado.find((sala) => sala.idDaSala === idDaSala) ?? null;
        }
        return resultado;
      });

      if (proximas && registrada) persistir(registrada);
    },
    [aplicar, persistir],
  );

  const renomear = useCallback(
    (idDaSala: string, rotulo: string) => {
      const codigo = normalizarCodigoDeSala(idDaSala);
      let renomeada: SalaDoIndice | null = null;
      const proximas = aplicar((atuais) => {
        const resultado = renomearSala(atuais, {
          idDaSala: codigo,
          rotulo,
          agora: Date.now(),
        });
        if (resultado !== atuais) {
          renomeada = resultado.find((sala) => sala.idDaSala === codigo) ?? null;
        }
        return resultado;
      });

      if (proximas && renomeada) persistir(renomeada);
    },
    [aplicar, persistir],
  );

  const esquecer = useCallback(
    (idDaSala: string) => {
      const codigo = normalizarCodigoDeSala(idDaSala);
      const proximas = aplicar((atuais) => esquecerSala(atuais, codigo));
      if (proximas) removerRemoto(codigo);
    },
    [aplicar, removerRemoto],
  );

  // Merge com o índice remoto: o local entra primeiro e vence o empate.
  useEffect(() => {
    if (!usuarioId) return;
    let cancelado = false;
    setEstaCarregando(true);

    void carregarSalasDoPerfil(usuarioId)
      .then((remotas) => {
        if (cancelado) return;
        const mescladas = mesclarIndices(salasRef.current, remotas);
        if (indicesIguais(mescladas, salasRef.current)) return;
        substituir(mescladas);
      })
      .catch((erro: unknown) => {
        degradar(
          "Não foi possível sincronizar o índice de salas com o perfil; o cache local foi mantido.",
          erro,
          `indice-remoto:${usuarioId}`,
        );
      })
      .finally(() => {
        if (!cancelado) setEstaCarregando(false);
      });

    return () => {
      cancelado = true;
    };
  }, [usuarioId, substituir, degradar]);

  // Sala ativa: entra no índice imediatamente e é verificada em seguida.
  useEffect(() => {
    if (!idDaSalaAtiva) return;
    const idDaSala = normalizarCodigoDeSala(idDaSalaAtiva);
    if (!ehCodigoDeSalaValido(idDaSala)) return;

    registrar({ idDaSala });
    if (!usuarioId) return;

    let cancelado = false;
    void verificarAcessoASala(idDaSala, usuarioId)
      .then((acesso) => {
        if (cancelado) return;
        if (acesso.situacao === "acesso-confirmado") {
          registrar({ idDaSala, papel: acesso.papel });
        } else if (
          acesso.situacao === "sem-permissao" ||
          acesso.situacao === "sala-inexistente"
        ) {
          esquecer(idDaSala);
        }
      })
      .catch((erro: unknown) => {
        degradar(
          "Não foi possível confirmar o acesso à sala ativa.",
          erro,
          `acesso:${idDaSala}`,
        );
      });

    return () => {
      cancelado = true;
    };
  }, [idDaSalaAtiva, usuarioId, registrar, esquecer, degradar]);

  const salasDoDono = useMemo(
    () => salas.filter((sala) => sala.papel === "dono"),
    [salas],
  );

  return useMemo(
    () => ({
      salas,
      salasDoDono,
      estaCarregando,
      registrar,
      renomear,
      esquecer,
    }),
    [salas, salasDoDono, estaCarregando, registrar, renomear, esquecer],
  );
}
