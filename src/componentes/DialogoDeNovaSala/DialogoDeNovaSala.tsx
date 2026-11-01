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
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

interface PropsDoDialogoDeNovaSala {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  /** Cria a sala e a torna ativa; rejeita quando a criação falha. */
  onConfirmar: (rotulo?: string) => Promise<void>;
}

/**
 * Criação de sala com rótulo privado. Vazio é permitido — a sala passa a ser
 * identificada pelo próprio código no seletor.
 */
export function DialogoDeNovaSala({
  aberto,
  onOpenChange,
  onConfirmar,
}: PropsDoDialogoDeNovaSala) {
  const [rotulo, setRotulo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [estaCriando, setEstaCriando] = useState(false);

  useEffect(() => {
    if (aberto) {
      setRotulo("");
      setErro(null);
    }
  }, [aberto]);

  const confirmar = async () => {
    if (estaCriando) return;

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

    setEstaCriando(true);
    setErro(null);
    try {
      await onConfirmar(rotuloValidado);
      onOpenChange(false);
    } catch (falha) {
      registrarDegradacao({
        modulo: "DialogoDeNovaSala",
        mensagem: "Não foi possível criar a sala.",
        causa: falha,
      });
      setErro("Não foi possível criar a sala. Tente novamente.");
    } finally {
      setEstaCriando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nova sala</DialogTitle>
          <DialogDescription>
            Dê um nome para reconhecer esta sala. O nome é privado: só você o vê.
          </DialogDescription>
        </DialogHeader>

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
          {erro && (
            <p role="alert" className="text-xs text-destructive">
              {erro}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={estaCriando}
          >
            Cancelar
          </Button>
          <Button onClick={() => void confirmar()} disabled={estaCriando}>
            {estaCriando ? "Criando..." : "Criar sala"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
