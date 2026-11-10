import { useEffect, useState, type FormEvent } from "react";
import { useAutenticacao } from "@/biblioteca/useAutenticacao";
import { useIdentidade } from "@/ganchos/modelos/useIdentidade";
import { ErroDeAplicacao } from "@/servicos/erros/erros";
import { criarIdentidade, trocarApelido } from "@/servicos/persistencia/identidades";
import { normalizarNomeFixo, type Identidade } from "@/servicos/salas/identidade";
import { protegerPerfilComGoogle } from "@/servicos/salas/recuperacaoDoPerfil";
import { TransferirPerfilParaOutroAparelho } from "@/componentes/TransferenciaDePerfil/TransferenciaDePerfil";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import estilos from "./PainelDeIdentidade.module.css";

interface PropsDoPainelDeIdentidade {
  uid: string;
  apelidoInicial: string;
}

interface PropsDoFormulario extends PropsDoPainelDeIdentidade {
  identidade: Identidade | null;
}

const FORMATADOR_DA_DATA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function FormularioDaIdentidade({ uid, apelidoInicial, identidade }: PropsDoFormulario) {
  const [nomeFixo, definirNomeFixo] = useState("");
  const [apelido, definirApelido] = useState(identidade?.apelido ?? apelidoInicial);
  const [confirmou, definirConfirmacao] = useState(false);
  const [salvando, definirSalvando] = useState(false);
  const [erro, definirErro] = useState("");
  const [agora, definirAgora] = useState(Date.now);
  const proximaTroca = identidade?.proximaTrocaEm ?? 0;
  const aguardaPrazo = proximaTroca > agora;
  const nomeNormalizado = normalizarNomeFixo(nomeFixo);

  useEffect(() => {
    if (!aguardaPrazo) return;
    const temporizador = window.setTimeout(() => definirAgora(Date.now()), Math.max(1, proximaTroca - Date.now()));
    return () => window.clearTimeout(temporizador);
  }, [aguardaPrazo, proximaTroca, agora]);

  async function salvar(evento: FormEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    if (salvando || aguardaPrazo || (!identidade && !confirmou)) return;
    definirSalvando(true);
    definirErro("");
    try {
      if (identidade) await trocarApelido(uid, apelido);
      else await criarIdentidade(uid, nomeNormalizado, apelido);
    } catch (falha) {
      registrarDegradacao({ modulo: "PainelDeIdentidade", mensagem: "Falha ao salvar perfil.", causa: falha });
      definirErro(falha instanceof ErroDeAplicacao ? falha.message : "Não foi possível salvar o perfil.");
    } finally {
      definirSalvando(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={(evento) => void salvar(evento)}>
      {identidade ? (
        <p className="text-sm">Nome fixo <strong className="break-all">@{identidade.nomeFixo}</strong></p>
      ) : (
        <div className="space-y-1">
          <label className="block text-sm font-medium" htmlFor="nome-fixo">Nome fixo</label>
          <input id="nome-fixo" className={estilos.campo} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            required value={nomeFixo} placeholder="@miguel27" disabled={salvando} aria-describedby="regra-do-nome-fixo"
            onChange={(evento) => { definirNomeFixo(evento.target.value); definirConfirmacao(false); }} />
          <p id="regra-do-nome-fixo" className="text-xs text-muted-foreground">
            Use de 3 a 24 caracteres, começando com uma letra sem acento. O nome é único e permanente.
          </p>
        </div>
      )}
      <div className="space-y-1">
        <label className="block text-sm font-medium" htmlFor="apelido-do-perfil">Apelido</label>
        <input id="apelido-do-perfil" className={estilos.campo} required
          value={apelido} disabled={salvando || aguardaPrazo}
          onChange={(evento) => definirApelido(evento.target.value)} />
        <p className="text-xs text-muted-foreground">
          {aguardaPrazo ? `Próxima troca em ${FORMATADOR_DA_DATA.format(proximaTroca)}.` : "Pode ser trocado a cada sete dias."}
        </p>
      </div>
      {!identidade && nomeNormalizado && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={confirmou} disabled={salvando} onChange={(evento) => definirConfirmacao(evento.target.checked)} />
          <span>Confirmo que @{nomeNormalizado} será meu nome fixo e não poderá ser alterado.</span>
        </label>
      )}
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {!aguardaPrazo && (
        <button type="submit" disabled={salvando || (!identidade && !confirmou)}
          className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-60">
          {salvando ? "Salvando…" : identidade ? "Salvar apelido" : "Reservar nome fixo"}
        </button>
      )}
    </form>
  );
}

function ProtecaoDoPerfil() {
  const { user } = useAutenticacao();
  const [protegeu, definirProtegeu] = useState(false);
  const [vinculando, definirVinculando] = useState(false);
  const [mensagem, definirMensagem] = useState("");
  const protegido = protegeu || user?.providerData?.some((provedor) => provedor.providerId === "google.com");

  async function proteger(): Promise<void> {
    if (vinculando) return;
    definirVinculando(true);
    definirMensagem("");
    try {
      const resultado = await protegerPerfilComGoogle();
      if (resultado === "protegido") definirProtegeu(true);
      else definirMensagem("Vinculação cancelada. Você pode tentar novamente.");
    } catch (erro) {
      registrarDegradacao({ modulo: "ProtecaoDoPerfil", mensagem: "Falha ao proteger o perfil.", causa: erro });
      definirMensagem(erro instanceof ErroDeAplicacao ? erro.message : "Não foi possível proteger o perfil.");
    } finally {
      definirVinculando(false);
    }
  }

  return (
    <section aria-label="Recuperação do perfil" className="space-y-2 border-t border-border pt-3">
      <p className="text-sm text-muted-foreground">
        Use a mesma conta Google para recuperar o perfil e as salas em outro aparelho.
        Cópias da lista e notas ainda pendentes ficam no navegador onde foram salvas.
      </p>
      {protegido ? (
        <p role="status" className="text-sm font-medium">Perfil protegido com Google</p>
      ) : (
        <button type="button" disabled={!user || vinculando}
          className="rounded-md border border-input px-3 py-2 text-sm font-medium disabled:opacity-60"
          onClick={() => void proteger()}>
          {vinculando ? "Protegendo perfil…" : "Proteger meu perfil com Google"}
        </button>
      )}
      {mensagem && <p role="status" className="text-sm">{mensagem}</p>}
    </section>
  );
}

export function PainelDeIdentidade(propriedades: PropsDoPainelDeIdentidade) {
  const consulta = useIdentidade(propriedades.uid);
  return (
    <details className="rounded-xl border border-border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Meu perfil</summary>
      <div className="space-y-2 px-4 pb-4">
        <p className="text-sm text-muted-foreground">Seu apelido e seu @nome aparecem para quem participa das suas listas.</p>
        {consulta.tipo === "carregando" && <p role="status" className="text-sm">Carregando perfil…</p>}
        {consulta.tipo === "falha" && <p role="alert" className="text-sm">Não foi possível carregar o perfil. Abra Participantes novamente para tentar.</p>}
        {consulta.tipo === "carregada" && (
          <FormularioDaIdentidade
            key={consulta.identidade?.proximaTrocaEm ?? "novo"}
            {...propriedades}
            identidade={consulta.identidade}
          />
        )}
        <ProtecaoDoPerfil />
        <TransferirPerfilParaOutroAparelho />
      </div>
    </details>
  );
}
