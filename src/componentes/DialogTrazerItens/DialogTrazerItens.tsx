import { useEffect, useMemo, useState } from 'react';
import { ShoppingCart } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import { formatarQuantidade } from '@/utilitarios/formatacao/quantidade';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import type { ResultadoDeTrazerItens } from '@/servicos/compras/trazerItensParaLista';
import type { ItemDoHistorico } from '@/tipos';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/componentes/ui/dialog';
import { calcularSubtotalDoItem } from '@/servicos/analises/calculos';
import estilos from './DialogTrazerItens.module.css';

export interface PropsDoDialogTrazerItens {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  itens: readonly ItemDoHistorico[];
  aoConfirmar: (idsSelecionados: readonly string[]) => Promise<ResultadoDeTrazerItens>;
}

function rotuloDeItens(quantidade: number): string {
  return `${quantidade} ${quantidade === 1 ? 'item' : 'itens'}`;
}

export function DialogTrazerItens({
  open,
  onOpenChange,
  itens,
  aoConfirmar,
}: PropsDoDialogTrazerItens) {
  const { showToast } = useAvisoSuperior();
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(new Set());
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (open) {
      setSelecionados(new Set());
      setEnviando(false);
    }
  }, [open]);

  const todosSelecionados = useMemo(
    () => itens.length > 0 && itens.every((item) => selecionados.has(item.id)),
    [itens, selecionados],
  );

  const alternarItem = (id: string): void => {
    setSelecionados((atuais) => {
      const proximo = new Set(atuais);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  };

  const selecionarTodos = (): void => {
    setSelecionados(new Set(itens.map((item) => item.id)));
  };

  const limparSelecao = (): void => {
    setSelecionados(new Set());
  };

  const confirmar = async (): Promise<void> => {
    if (selecionados.size === 0 || enviando) return;
    setEnviando(true);
    try {
      const resultado = await aoConfirmar([...selecionados]);
      if (resultado.trazidos > 0) {
        showToast(
          `${rotuloDeItens(resultado.trazidos)} ${resultado.trazidos === 1 ? 'trazido' : 'trazidos'} para a lista`,
        );
      }
      if (resultado.falhas > 0) {
        showToast(
          resultado.falhas === 1
            ? '1 item não pôde ser trazido.'
            : `${rotuloDeItens(resultado.falhas)} não puderam ser trazidos.`,
          'erro',
        );
      }
      if (resultado.trazidos > 0) {
        setSelecionados(new Set());
        onOpenChange(false);
      }
    } catch (erro) {
      registrarDegradacao({
        modulo: 'DialogTrazerItens',
        mensagem: 'Falha ao trazer os itens da compra para a lista.',
        causa: erro,
        chave: 'trazer-itens',
      });
      showToast('Não foi possível trazer os itens para a lista.', 'erro');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto p-6">
        <DialogHeader className="pb-3 border-b border-border">
          <DialogTitle className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            Trazer itens para a lista
          </DialogTitle>
          <DialogDescription>
            Escolha os itens da compra que devem voltar para a lista viva. Nada
            é trazido sem a sua confirmação.
          </DialogDescription>
        </DialogHeader>

        {itens.length === 0 ? (
          <p className={estilos.vazio}>Esta nota não tem itens fiscais guardados.</p>
        ) : (
          <>
            <div className={estilos.acoesDaLista}>
              <button
                type="button"
                onClick={selecionarTodos}
                disabled={todosSelecionados}
                className={estilos.acaoDaLista}
              >
                Selecionar todos
              </button>
              <button
                type="button"
                onClick={limparSelecao}
                disabled={selecionados.size === 0}
                className={estilos.acaoDaLista}
              >
                Limpar seleção
              </button>
              <span className={estilos.contagem}>
                {selecionados.size} de {itens.length} selecionados
              </span>
            </div>

            <ul className={estilos.lista}>
              {itens.map((item) => (
                <li key={item.id}>
                  <label className={estilos.item}>
                    <input
                      type="checkbox"
                      checked={selecionados.has(item.id)}
                      onChange={() => alternarItem(item.id)}
                      className={estilos.caixa}
                    />
                    <span className={estilos.descricao}>
                      <span className={estilos.nome}>{item.name}</span>
                      <span className={estilos.detalhe}>
                        {formatarQuantidade(item.qty)} · {formatarMoeda(calcularSubtotalDoItem(item))}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}

        <DialogFooter className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className={estilos.botaoSecundario}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void confirmar()}
            disabled={selecionados.size === 0 || enviando}
            className={estilos.botaoPrincipal}
          >
            {enviando ? 'Trazendo…' : `Trazer ${rotuloDeItens(selecionados.size)}`}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default DialogTrazerItens;
