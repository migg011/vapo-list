import { useCallback, useEffect, useState } from "react";
import CabecalhoSecundario from "@/componentes/CabecalhoSecundario/CabecalhoSecundario";
import { useParticipantesDaSala } from "@/ganchos/modelos/useParticipantesDaSala";
import { useIdentidade } from "@/ganchos/modelos/useIdentidade";
import { useGestaoDeParticipantes } from "@/ganchos/modelos/useGestaoDeParticipantes";
import { usePresencasDaSala } from "@/ganchos/modelos/usePresencasDaSala";
import { PainelDeIdentidade } from "@/componentes/PainelDeIdentidade/PainelDeIdentidade";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/componentes/ui/alert-dialog";
import type { AcaoDeParticipante } from "@/servicos/persistencia/gestaoDeParticipantes";
import type { ParticipanteDaSala } from "@/servicos/persistencia/participantesDaSala";
import estilos from "./TelaDeParticipantes.module.css";
import { identificarApelidosRepetidos } from "@/servicos/salas/rotulosDosParticipantes";
import type { Identidade } from "@/servicos/salas/identidade";

const CONFIRMACOES: Record<AcaoDeParticipante, { titulo: string; descricao: string; botao: string }> = {
  transferir: {
    titulo: "Transferir propriedade?",
    descricao: "A outra pessoa passará a gerenciar a lista. Você continuará na lista como contribuidor.",
    botao: "Transferir propriedade",
  },
  remover: {
    titulo: "Remover acesso?",
    descricao: "Este perfil perderá o acesso à lista. O convite voltará a funcionar para ele após a liberação.",
    botao: "Remover acesso",
  },
  liberar: {
    titulo: "Liberar entrada?",
    descricao: "A pessoa poderá entrar novamente usando o código ou link da lista.",
    botao: "Liberar entrada",
  },
};

interface PropsDaTelaDeParticipantes {
  idDaSala: string;
  idDaPessoaAtual: string | null;
  idDoDonoDaSala: string | null;
  estaOnline: boolean;
  apelidoInicial?: string;
  aoAbrirMenu: () => void;
  aoVoltarParaLista: () => void;
}

function NomeDoParticipante({ id, nome }: ParticipanteDaSala) {
  const consulta = useIdentidade(id);
  const identidade = consulta.tipo === "carregada" ? consulta.identidade : null;
  return (
    <>
      {identidade?.apelido ?? nome}
      {identidade && <span className="block break-all text-xs font-normal text-muted-foreground">@{identidade.nomeFixo}</span>}
    </>
  );
}

function ObservarIdentidade({ uid, aoConsultar }: {
  uid: string;
  aoConsultar: (uid: string, identidade: Identidade | null) => void;
}) {
  const consulta = useIdentidade(uid);
  const identidade = consulta.tipo === "carregada" ? consulta.identidade : null;
  useEffect(() => aoConsultar(uid, identidade), [uid, identidade, aoConsultar]);
  return null;
}

export function TelaDeParticipantes({
  idDaSala, idDaPessoaAtual, idDoDonoDaSala, estaOnline, apelidoInicial = "", aoAbrirMenu, aoVoltarParaLista,
}: PropsDaTelaDeParticipantes) {
  const { consulta, tentarNovamente } = useParticipantesDaSala(idDaSala);
  const participantes = consulta.tipo === "carregada" ? consulta.participantes : [];
  const presentes = usePresencasDaSala(idDaSala, estaOnline);
  const [identidades, definirIdentidades] = useState<Record<string, Identidade | null>>({});
  const consultarIdentidade = useCallback((uid: string, identidade: Identidade | null) => {
    definirIdentidades((atuais) => {
      const anterior = atuais[uid];
      if (anterior?.apelido === identidade?.apelido && anterior?.nomeFixo === identidade?.nomeFixo) return atuais;
      return { ...atuais, [uid]: identidade };
    });
  }, []);
  const pessoas = participantes.map(({ id, nome }) => ({
    id, apelido: identidades[id]?.apelido ?? nome, nomeFixo: identidades[id]?.nomeFixo,
  }));
  const identificadores = identificarApelidosRepetidos(pessoas);
  const pessoasPresentes = pessoas.filter(({ id }) => presentes.has(id));
  const podeGerenciar = estaOnline && Boolean(idDaPessoaAtual && idDaPessoaAtual === idDoDonoDaSala);
  const gestao = useGestaoDeParticipantes(idDaSala, podeGerenciar);
  const confirmacao = gestao.pedido ? CONFIRMACOES[gestao.pedido.acao] : null;

  return (
    <>
      <CabecalhoSecundario title="Participantes" onMenuClick={aoAbrirMenu} onCartClick={aoVoltarParaLista} />
      <main className={estilos.conteudo}>
        <h2 className="text-lg font-semibold">Quem tem acesso a esta lista</h2>
        <p className="text-sm text-muted-foreground">Pessoas vinculadas à sala {idDaSala}.</p>
        <p className="text-sm text-muted-foreground">
          Dono e contribuidores podem editar itens, fechar o mês e registrar notas. O dono gerencia o acesso e pode excluir o histórico ou a lista.
        </p>
        {idDaPessoaAtual && estaOnline && <PainelDeIdentidade uid={idDaPessoaAtual} apelidoInicial={apelidoInicial} />}
        {!estaOnline ? (
          <p role="status" className="text-sm text-muted-foreground">Conecte-se para consultar os participantes.</p>
        ) : consulta.tipo === "falha" ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Não foi possível consultar os participantes desta lista.</p>
            <button type="button" className="rounded-md border border-border px-3 py-2" onClick={tentarNovamente}>
              Tentar novamente
            </button>
          </div>
        ) : consulta.tipo === "carregando" ? (
          <p role="status" className="text-sm text-muted-foreground">Carregando participantes…</p>
        ) : participantes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum participante disponível.</p>
        ) : (
          <>
          {pessoasPresentes.length > 0 && (
            <section aria-label="Vendo agora">
              <h2 className="text-base font-semibold">Vendo agora</h2>
              <ul className="flex flex-wrap gap-2">
                {pessoasPresentes.map(({ id, apelido }) => (
                  <li key={id} className="rounded-full bg-primary/10 px-2 py-1 text-sm">
                    {apelido}{identificadores.has(id) && ` · ${identificadores.get(id)}`}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ul aria-label="Pessoas com acesso à lista" className="divide-y rounded-xl border border-border bg-card px-4">
            {participantes.map((participante, indice) => {
              const pessoa = pessoas[indice];
              const identificador = identificadores.get(pessoa.id) ?? (pessoa.nomeFixo ? `@${pessoa.nomeFixo}` : null);
              const papel = !idDoDonoDaSala ? "Participante" : participante.id === idDoDonoDaSala ? "Dono da lista" : "Contribuidor";
              return (
                <li key={participante.id} className={estilos.participante}>
                  <div className="min-w-0 break-words font-medium">
                    <ObservarIdentidade uid={pessoa.id} aoConsultar={consultarIdentidade} />
                    {pessoa.apelido}
                    {identificador && <span className="block break-all text-xs font-normal text-muted-foreground">{identificador}</span>}
                    {participante.id === idDaPessoaAtual && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Você</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">{papel}</span>
                    {presentes.has(participante.id) && (
                      <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                        Com a lista aberta
                      </span>
                    )}
                    {podeGerenciar && participante.id !== idDaPessoaAtual && (
                      <>
                        <button type="button" className={estilos.acao}
                          onClick={() => gestao.selecionar({ acao: "transferir", participante })}>Transferir propriedade</button>
                        <button type="button" className={`${estilos.acao} text-destructive`}
                          onClick={() => gestao.selecionar({ acao: "remover", participante })}>Remover acesso</button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          </>
        )}
        {podeGerenciar && gestao.falhaNaConsulta && (
          <p className="text-sm text-muted-foreground">Não foi possível consultar os acessos removidos. Abra a tela novamente para tentar.</p>
        )}
        {podeGerenciar && gestao.bloqueados.length > 0 && (
          <section aria-label="Acessos removidos" className="space-y-2">
            <h2 className="text-base font-semibold">Acessos removidos</h2>
            <ul className="divide-y rounded-xl border border-border bg-card px-4">
              {gestao.bloqueados.map((participante) => (
                <li key={participante.id} className={estilos.participante}>
                  <span className="min-w-0 break-words"><NomeDoParticipante {...participante} /></span>
                  <button type="button" className={estilos.acao}
                    onClick={() => gestao.selecionar({ acao: "liberar", participante })}>Liberar entrada</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <AlertDialog open={Boolean(confirmacao && podeGerenciar)} onOpenChange={(aberto) => {
        if (!aberto) gestao.selecionar(null);
      }}>
        {confirmacao && gestao.pedido && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmacao.titulo}</AlertDialogTitle>
              <AlertDialogDescription>
                <span className="mb-2 block font-medium"><NomeDoParticipante {...gestao.pedido.participante} /></span>
                {confirmacao.descricao}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {gestao.mensagem && <p role="alert" className="text-sm text-destructive">{gestao.mensagem}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={gestao.ocupado}>Cancelar</AlertDialogCancel>
              <button type="button" disabled={gestao.ocupado}
                className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
                onClick={() => void gestao.confirmar()}>
                {gestao.ocupado ? "Salvando…" : confirmacao.botao}
              </button>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  );
}
