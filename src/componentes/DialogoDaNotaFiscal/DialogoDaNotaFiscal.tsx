import { useMemo } from "react";
import { Copy, ExternalLink, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/componentes/ui/dialog";
import { ROTULO_DO_STATUS } from "@/constantes/rotulosDoStatus";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { calcularSubtotalDoItem } from "@/servicos/analises/calculos";
import { metadadosDaChaveDeAcesso } from "@/servicos/nfce/metadadosDaChave";
import type { ItemDoHistorico, NotaFiscalDoHistorico } from "@/tipos";
import { formatarChaveDeAcesso } from "@/utilitarios/formatacao/chaveDeAcesso";
import { formatarCnpj } from "@/utilitarios/formatacao/cnpj";
import { formatarData } from "@/utilitarios/formatacao/data";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { formatarQuantidade } from "@/utilitarios/formatacao/quantidade";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import estilos from "./DialogoDaNotaFiscal.module.css";

interface PropsDoDialogoDaNotaFiscal {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  nomeDoMes: string;
  nota: NotaFiscalDoHistorico | null;
  itensDaNota: ItemDoHistorico[];
}

export function DialogoDaNotaFiscal({
  open,
  onOpenChange,
  nomeDoMes,
  nota,
  itensDaNota,
}: PropsDoDialogoDaNotaFiscal) {
  const { showToast } = useAvisoSuperior();
  const metadados = useMemo(
    () => (nota ? metadadosDaChaveDeAcesso(nota.chaveDeAcesso) : null),
    [nota],
  );

  if (!nota) return null;

  // O que veio do HTML da SEFAZ (loja e dia) tem prioridade; o que falta cai
  // na chave (CNPJ, UF e mês). Tudo é opcional: nota antiga não quebra a tela.
  const cnpj = nota.cnpj ?? metadados?.cnpj;
  const uf = nota.uf ?? metadados?.uf;
  const emissao = nota.dataDeEmissao ? formatarData(nota.dataDeEmissao) : metadados?.mesDeEmissao;
  const temDadosFiscais = Boolean(nota.nomeDaLoja || cnpj || uf || emissao);

  async function copiarChave(): Promise<void> {
    if (!nota) return;
    if (!navigator.clipboard) {
      showToast("Não foi possível copiar a chave neste navegador.", "erro");
      return;
    }
    try {
      await navigator.clipboard.writeText(nota.chaveDeAcesso);
      showToast("Chave copiada", "sucesso", 2000);
    } catch (erro) {
      registrarDegradacao({
        modulo: "DialogoDaNotaFiscal",
        mensagem: "Falha ao copiar a chave de acesso da nota.",
        causa: erro,
      });
      showToast("Não foi possível copiar a chave.", "erro");
    }
  }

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

        <div className="space-y-5 pt-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {nota.nomeDaLoja && (
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs uppercase tracking-widest text-muted-foreground">Loja</dt>
                <dd className="font-semibold break-words">{nota.nomeDaLoja}</dd>
              </div>
            )}
            {cnpj && (
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted-foreground">CNPJ</dt>
                <dd className="font-semibold" title={cnpj}>
                  {formatarCnpj(cnpj)}
                </dd>
              </div>
            )}
            {uf && (
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted-foreground">UF</dt>
                <dd className="font-semibold">{uf}</dd>
              </div>
            )}
            {emissao && (
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted-foreground">Emissão</dt>
                <dd className="font-semibold">{emissao}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs uppercase tracking-widest text-muted-foreground">Total da nota</dt>
              <dd className="font-semibold tabular-nums">{formatarMoeda(nota.total)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-widest text-muted-foreground">Itens</dt>
              <dd className="font-semibold tabular-nums">{nota.quantidadeDeItens}</dd>
            </div>
          </dl>

          {!temDadosFiscais && (
            <p className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
              Não foi possível ler o CNPJ e a UF desta chave de acesso antiga. O total e os itens abaixo
              continuam válidos.
            </p>
          )}

          <section aria-label="Chave de acesso" className="space-y-2">
            <h3 className="text-sm font-bold text-foreground">Chave de acesso</h3>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
              <code className={estilos.chave}>{formatarChaveDeAcesso(nota.chaveDeAcesso)}</code>
              <button
                type="button"
                onClick={() => void copiarChave()}
                className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-emerald-700 transition-colors hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-900/40"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copiar
              </button>
            </div>
            {metadados?.urlDeConsultaNaSefaz && (
              <a
                href={metadados.urlDeConsultaNaSefaz}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Consultar na SEFAZ
              </a>
            )}
          </section>

          <section aria-label="Itens da nota" className="space-y-2">
            <h3 className="text-sm font-bold text-foreground">Itens da nota · {itensDaNota.length}</h3>
            {itensDaNota.length > 0 ? (
              <ul className="divide-y rounded-xl border border-border bg-card px-4 text-sm">
                {itensDaNota.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0 break-words">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-muted-foreground">
                        Qtd. {formatarQuantidade(item.qty)} · {ROTULO_DO_STATUS[item.status]}
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatarMoeda(calcularSubtotalDoItem(item))}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Os itens desta nota não estão disponíveis no histórico deste mês.
              </p>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
