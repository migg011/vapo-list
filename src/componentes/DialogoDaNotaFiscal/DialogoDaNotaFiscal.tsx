import { useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/componentes/ui/dialog";
import { AbaMetadadosNota } from "@/componentes/AbaMetadadosNota/AbaMetadadosNota";
import { CompraImutavel } from "@/componentes/CompraImutavel/CompraImutavel";
import type { ItemDoHistorico, NotaFiscalDoHistorico } from "@/tipos";
import estilos from "./DialogoDaNotaFiscal.module.css";

type AbaDaNota = "metadados" | "itens";

interface PropsDoDialogoDaNotaFiscal {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  nomeDoMes: string;
  nota: NotaFiscalDoHistorico | null;
  itensDaNota: ItemDoHistorico[];
  /** Cidade do emitente, quando o parser da SEFAZ a trouxer. */
  cidade?: string;
}

export function DialogoDaNotaFiscal({
  open,
  onOpenChange,
  nomeDoMes,
  nota,
  itensDaNota,
  cidade,
}: PropsDoDialogoDaNotaFiscal) {
  const [abaAtiva, setAbaAtiva] = useState<AbaDaNota>("metadados");
  const chave = nota?.chaveDeAcesso ?? null;

  useEffect(() => {
    setAbaAtiva("metadados");
  }, [chave]);

  // Notas novas guardam os itens fiscais; as antigas caem na derivação por
  // prefixo do id (o `itensDaNota` que o modal já calcula).
  const itensFiscais = useMemo(
    () => nota?.itens ?? itensDaNota,
    [nota, itensDaNota],
  );

  if (!nota) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto p-6">
        <DialogHeader className="border-b border-border pb-4 pr-8">
          <DialogTitle className="flex items-center gap-3 text-xl font-semibold tracking-tight">
            <span className="rounded-lg bg-emerald-100 p-2 dark:bg-emerald-900/40">
              <FileText className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            </span>
            Nota fiscal de {nomeDoMes}
          </DialogTitle>
          <DialogDescription>
            Dados da NFC-e registrada neste mês e os itens que ela trouxe.
          </DialogDescription>
        </DialogHeader>

        <div className={estilos.abas} role="tablist" aria-label="Seções da nota fiscal">
          <button
            type="button"
            role="tab"
            id="aba-da-nota-metadados"
            aria-selected={abaAtiva === "metadados"}
            aria-controls="painel-da-nota-metadados"
            onClick={() => setAbaAtiva("metadados")}
            className={estilos.aba}
          >
            Metadados
          </button>
          <button
            type="button"
            role="tab"
            id="aba-da-nota-itens"
            aria-selected={abaAtiva === "itens"}
            aria-controls="painel-da-nota-itens"
            onClick={() => setAbaAtiva("itens")}
            className={estilos.aba}
          >
            Itens da nota · {itensFiscais.length}
          </button>
        </div>

        <div className="pt-4">
          {abaAtiva === "metadados" ? (
            <div
              role="tabpanel"
              id="painel-da-nota-metadados"
              aria-labelledby="aba-da-nota-metadados"
            >
              <AbaMetadadosNota nota={nota} {...(cidade ? { cidade } : {})} />
            </div>
          ) : (
            <div
              role="tabpanel"
              id="painel-da-nota-itens"
              aria-labelledby="aba-da-nota-itens"
            >
              <CompraImutavel nota={nota} itens={itensFiscais} />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
