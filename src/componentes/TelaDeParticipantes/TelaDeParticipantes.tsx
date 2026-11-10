import CabecalhoSecundario from "@/componentes/CabecalhoSecundario/CabecalhoSecundario";
import { useParticipantesDaSala } from "@/ganchos/modelos/useParticipantesDaSala";
import { useIdentidade } from "@/ganchos/modelos/useIdentidade";
import { PainelDeIdentidade } from "@/componentes/PainelDeIdentidade/PainelDeIdentidade";
import type { ParticipanteDaSala } from "@/servicos/persistencia/participantesDaSala";
import estilos from "./TelaDeParticipantes.module.css";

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

export function TelaDeParticipantes({
  idDaSala, idDaPessoaAtual, idDoDonoDaSala, estaOnline, apelidoInicial = "", aoAbrirMenu, aoVoltarParaLista,
}: PropsDaTelaDeParticipantes) {
  const { consulta, tentarNovamente } = useParticipantesDaSala(idDaSala);
  const participantes = consulta.tipo === "carregada" ? consulta.participantes : [];

  return (
    <>
      <CabecalhoSecundario title="Participantes" onMenuClick={aoAbrirMenu} onCartClick={aoVoltarParaLista} />
      <main className={estilos.conteudo}>
        <h2 className="text-lg font-semibold">Quem tem acesso a esta lista</h2>
        <p className="text-sm text-muted-foreground">Pessoas vinculadas à sala {idDaSala}.</p>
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
          <ul aria-label="Pessoas com acesso à lista" className="divide-y rounded-xl border border-border bg-card px-4">
            {participantes.map((participante) => {
              const papel = !idDoDonoDaSala ? "Participante" : participante.id === idDoDonoDaSala ? "Dono da lista" : "Contribuidor";
              return (
                <li key={participante.id} className={estilos.participante}>
                  <div className="min-w-0 break-words font-medium">
                    <NomeDoParticipante {...participante} />
                    {participante.id === idDaPessoaAtual && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Você</span>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">{papel}</span>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
