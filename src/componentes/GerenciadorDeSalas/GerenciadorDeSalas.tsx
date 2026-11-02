import { useState } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Input } from "@/componentes/ui/input";
import { DialogoCriarOuEntrarNaSala } from "@/componentes/DialogoCriarOuEntrarNaSala/DialogoCriarOuEntrarNaSala";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import {
  LIMITE_DO_ROTULO_DE_SALA,
  type SalaDoIndice,
} from "@/servicos/salas/indiceDeSalas";

interface PropsDoGerenciadorDeSalas {
  salas: SalaDoIndice[];
  idDaSalaAtiva: string | null;
  onTrocarDeSala: (idDaSala: string) => void;
  onRenomearSala: (idDaSala: string, rotulo: string) => void;
  onCriarSala: (rotulo?: string) => Promise<void>;
  onEntrarNaSala: (codigo: string) => Promise<void>;
}

/**
 * Seletor das salas do usuário, embaixo do código da sala atual. A troca é
 * instantânea (sem recarregar) e o rótulo é só local: nunca é gravado no
 * documento compartilhado da sala.
 */
export function GerenciadorDeSalas({
  salas,
  idDaSalaAtiva,
  onTrocarDeSala,
  onRenomearSala,
  onCriarSala,
  onEntrarNaSala,
}: PropsDoGerenciadorDeSalas) {
  const [dialogoAberto, setDialogoAberto] = useState(false);
  const [idEmEdicao, setIdEmEdicao] = useState<string | null>(null);
  const [rotuloEmEdicao, setRotuloEmEdicao] = useState("");
  const [erroDaEdicao, setErroDaEdicao] = useState<string | null>(null);

  const iniciarEdicao = (sala: SalaDoIndice) => {
    setIdEmEdicao(sala.idDaSala);
    setRotuloEmEdicao(sala.rotulo);
    setErroDaEdicao(null);
  };

  const cancelarEdicao = () => {
    setIdEmEdicao(null);
    setRotuloEmEdicao("");
    setErroDaEdicao(null);
  };

  const salvarEdicao = () => {
    if (!idEmEdicao) return;
    try {
      onRenomearSala(idEmEdicao, rotuloEmEdicao);
      cancelarEdicao();
    } catch (falha) {
      setErroDaEdicao(
        falha instanceof ErroDeValidacao
          ? falha.message
          : "Não foi possível renomear a sala.",
      );
    }
  };

  return (
    <div className="px-4 py-3 border-b space-y-2">
      <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">
        Suas salas
      </span>

      {salas.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhuma sala ainda. Crie uma para separar suas listas.
        </p>
      ) : (
        <ul className="space-y-1 max-h-56 overflow-y-auto">
          {salas.map((sala) => {
            const ativa = sala.idDaSala === idDaSalaAtiva;
            const editando = sala.idDaSala === idEmEdicao;

            if (editando) {
              return (
                <li key={sala.idDaSala} className="space-y-1">
                  <div className="flex items-center gap-1">
                    <Input
                      value={rotuloEmEdicao}
                      maxLength={LIMITE_DO_ROTULO_DE_SALA}
                      autoFocus
                      aria-label={`Novo nome para ${sala.rotulo}`}
                      className="h-8 text-sm"
                      onChange={(evento) => setRotuloEmEdicao(evento.target.value)}
                      onKeyDown={(evento) => {
                        if (evento.key === "Enter") salvarEdicao();
                        if (evento.key === "Escape") cancelarEdicao();
                      }}
                    />
                    <button
                      type="button"
                      onClick={salvarEdicao}
                      aria-label="Salvar nome da sala"
                      title="Salvar"
                      className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-primary transition-colors shrink-0"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={cancelarEdicao}
                      aria-label="Cancelar renomeio"
                      title="Cancelar"
                      className="p-1.5 rounded-md hover:bg-muted text-muted-foreground transition-colors shrink-0"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {erroDaEdicao && (
                    <p role="alert" className="text-xs text-destructive">
                      {erroDaEdicao}
                    </p>
                  )}
                </li>
              );
            }

            return (
              <li key={sala.idDaSala}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onTrocarDeSala(sala.idDaSala)}
                    aria-current={ativa ? "true" : undefined}
                    className={`flex-1 min-w-0 text-left rounded-lg px-2 py-2 flex items-center gap-2 transition-colors ${
                      ativa
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-muted/60 text-foreground"
                    }`}
                  >
                    <span className="w-3.5 shrink-0">
                      {ativa && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span className="flex flex-col min-w-0">
                      <span className="text-sm font-medium truncate">
                        {sala.rotulo}
                      </span>
                      {sala.rotulo !== sala.idDaSala && (
                        <span className="text-[10px] font-mono text-muted-foreground truncate">
                          {sala.idDaSala}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => iniciarEdicao(sala)}
                    aria-label={`Renomear ${sala.rotulo}`}
                    title="Renomear"
                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-primary transition-colors shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setDialogoAberto(true)}
        className="w-full rounded-lg border border-dashed border-border px-2 py-2 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground hover:text-primary hover:border-primary/60 transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
        Nova sala ou entrar
      </button>

      <DialogoCriarOuEntrarNaSala
        aberto={dialogoAberto}
        onOpenChange={setDialogoAberto}
        onConfirmar={onCriarSala}
        onEntrar={onEntrarNaSala}
      />
    </div>
  );
}

export default GerenciadorDeSalas;
