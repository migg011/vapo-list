import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/componentes/ui/dialog";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import {
  LIMITE_DO_ROTULO_DE_SALA,
  validarRotuloDeSala,
} from "@/servicos/salas/indiceDeSalas";
import { validarCodigoDeSala } from "@/servicos/salas/codigoDaSala";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

interface PropsDoDialogoCriarOuEntrarNaSala {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  /** Cria a sala e a torna ativa; rejeita quando a criação falha. */
  onConfirmar: (rotulo?: string) => Promise<void>;
  /** Valida o documento da sala e entra; rejeita quando ela não existe. */
  onEntrar: (codigo: string) => Promise<void>;
}

type ModoDoDialogo = "criar" | "entrar";

/** Causa amigável para uma entrada recusada (o resto vira mensagem genérica). */
function mensagemDeEntrada(falha: unknown): string {
  if (falha instanceof ErroDeValidacao) return falha.message;
  if (falha instanceof Error && falha.message === "Lista não encontrada") {
    return "Sala não encontrada. Confira o código e tente novamente.";
  }
  return "Não foi possível entrar na sala. Tente novamente.";
}

/**
 * Seletor dual de sala: criar uma nova com rótulo privado OU entrar numa
 * existente digitando o código (o documento é validado pela consulta em
 * `onEntrar`). Vazio é permitido no rótulo — a sala passa a se identificar
 * pelo próprio código no seletor.
 */
export function DialogoCriarOuEntrarNaSala({
  aberto,
  onOpenChange,
  onConfirmar,
  onEntrar,
}: PropsDoDialogoCriarOuEntrarNaSala) {
  const [modo, setModo] = useState<ModoDoDialogo>("criar");
  const [rotulo, setRotulo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [estaProcessando, setEstaProcessando] = useState(false);

  useEffect(() => {
    if (aberto) {
      setModo("criar");
      setRotulo("");
      setCodigo("");
      setErro(null);
    }
  }, [aberto]);

  const trocarModo = (proximo: ModoDoDialogo) => {
    if (estaProcessando || proximo === modo) return;
    setModo(proximo);
    setErro(null);
  };

  const criar = async () => {
    if (estaProcessando) return;

    const texto = rotulo.trim();
    let rotuloValidado: string | undefined;
    if (texto) {
      try {
        rotuloValidado = validarRotuloDeSala(texto);
      } catch (falha) {
        setErro(
          falha instanceof ErroDeValidacao
            ? falha.message
            : "Rótulo inválido para a sala.",
        );
        return;
      }
    }

    setEstaProcessando(true);
    setErro(null);
    try {
      await onConfirmar(rotuloValidado);
      onOpenChange(false);
    } catch (falha) {
      registrarDegradacao({
        modulo: "DialogoCriarOuEntrarNaSala",
        mensagem: "Não foi possível criar a sala.",
        causa: falha,
      });
      setErro("Não foi possível criar a sala. Tente novamente.");
    } finally {
      setEstaProcessando(false);
    }
  };

  const entrar = async () => {
    if (estaProcessando) return;

    let codigoValidado: string;
    try {
      codigoValidado = validarCodigoDeSala(codigo);
    } catch (falha) {
      setErro(
        falha instanceof ErroDeValidacao
          ? falha.message
          : "Código inválido para a sala.",
      );
      return;
    }

    setEstaProcessando(true);
    setErro(null);
    try {
      await onEntrar(codigoValidado);
      onOpenChange(false);
    } catch (falha) {
      registrarDegradacao({
        modulo: "DialogoCriarOuEntrarNaSala",
        mensagem: "Não foi possível entrar na sala.",
        causa: falha,
      });
      setErro(mensagemDeEntrada(falha));
    } finally {
      setEstaProcessando(false);
    }
  };

  const confirmar = () => (modo === "criar" ? criar() : entrar());

  const opcoes: Array<{ modo: ModoDoDialogo; rotulo: string }> = [
    { modo: "criar", rotulo: "Criar nova sala" },
    { modo: "entrar", rotulo: "Entrar com código" },
  ];

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nova sala ou entrar</DialogTitle>
          <DialogDescription>
            Crie uma sala nova com um nome privado ou entre em uma sala
            existente com o código.
          </DialogDescription>
        </DialogHeader>

        <div
          role="group"
          aria-label="Opções da sala"
          className="flex gap-2 rounded-lg bg-muted p-1"
        >
          {opcoes.map((opcao) => (
            <button
              key={opcao.modo}
              type="button"
              aria-pressed={modo === opcao.modo}
              disabled={estaProcessando}
              onClick={() => trocarModo(opcao.modo)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                modo === opcao.modo
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opcao.rotulo}
            </button>
          ))}
        </div>

        {modo === "criar" ? (
          <div className="flex flex-col gap-2 py-2">
            <label
              htmlFor="rotulo-da-nova-sala"
              className="text-sm font-medium text-foreground"
            >
              Nome da sala
            </label>
            <Input
              id="rotulo-da-nova-sala"
              value={rotulo}
              maxLength={LIMITE_DO_ROTULO_DE_SALA}
              placeholder="mercado, contas, documentos..."
              autoFocus
              onChange={(evento) => setRotulo(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") void confirmar();
              }}
              aria-invalid={erro !== null}
            />
            <p className="text-xs text-muted-foreground">
              Sem nome, a sala usa o próprio código.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 py-2">
            <label
              htmlFor="codigo-da-sala"
              className="text-sm font-medium text-foreground"
            >
              Código da sala
            </label>
            <Input
              id="codigo-da-sala"
              value={codigo}
              maxLength={16}
              placeholder="AI3B-7C3Z"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              onChange={(evento) => setCodigo(evento.target.value.toUpperCase())}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") void confirmar();
              }}
              aria-invalid={erro !== null}
            />
            <p className="text-xs text-muted-foreground">
              Peça o código a quem compartilhou a lista com você.
            </p>
          </div>
        )}

        {erro && (
          <p role="alert" className="text-xs text-destructive">
            {erro}
          </p>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={estaProcessando}
          >
            Cancelar
          </Button>
          <Button onClick={() => void confirmar()} disabled={estaProcessando}>
            {estaProcessando
              ? modo === "criar"
                ? "Criando..."
                : "Entrando..."
              : modo === "criar"
                ? "Criar sala"
                : "Entrar na sala"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
