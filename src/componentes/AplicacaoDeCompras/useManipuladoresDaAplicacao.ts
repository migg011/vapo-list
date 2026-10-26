import { useCallback, useMemo } from 'react';
import type { Item, Categoria } from '@/tipos';
import type { ResultadoDaListaDeCompras } from '@/componentes/AplicacaoDeCompras/tipos';
import { useFeedback } from '@/ganchos/ui/useFeedback';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';

export function useShoppingAppHandlers(list: ResultadoDaListaDeCompras) {
  const { showSuccess, showError, showInfo } = useFeedback();
  // Destruturação única: os callbacks abaixo usam campos do agregado —
  // o ESLint (exhaustive-deps) só rastreia vinculações locais, e o valor
  // da dep é a MESMA referência que `list.campo` carrega.
  const { adicionarItem, categorias, itens, idDaSala, removerRegistroDoHistorico, redefinirCategoriasCustomizadas, redefinirPreferencias, removerCategoria } = list;

  // useCallback nos handlers que chegam como prop DIRETA em filhos
  // (exportar/copiador/registro/configurações) — os demais só rodam
  // dentro de lambdas inline do próprio orquestrador, que não são
  // memoizáveis por referência.
  const handleAdd = useCallback(async (name: string, fallback: string, qty?: number) => {
    const r = await adicionarItem(name, fallback, qty);
    if (r.kind === 'error') return r;

    if (r.kind === 'merged') {
      showSuccess(`+1 ${r.item.name}`);
    } else if (r.kind === 'added') {
      const cat = categorias.find((c: Categoria) => c.id === r.categoryId);
      const catName = cat?.name ?? r.categoryId;
      showSuccess(`${r.item.name} adicionado em ${catName}`);
    }
    return r;
  }, [adicionarItem, categorias, showSuccess]);

  const handleConfirmReset = async () => {
    await list.redefinirTudo();
    showSuccess('Lista zerada');
  };

  const handleCreateCategory = (name: string) => {
    const id = list.adicionarCategoria(name);
    if (id) {
      showSuccess('Categoria criada');
      return true;
    }
    return false;
  };

  const handleConfirmRemove = (item: Item | null) => {
    if (item) {
      list.removerItem(item.id);
      showSuccess(`${item.name} removido`);
    }
  };

  const handleExportPDF = useCallback(async () => {
    if (itens.length === 0) {
      showInfo('Adicione itens antes de exportar');
      return;
    }
    try {
      // Dynamic import: jspdf+autotable (~110–125 kB gzip) sai do chunk
      // da sala e só carrega quando o usuário clica em exportar.
      const { exportarListaDeComprasEmPdf } = await import("@/servicos/analises/exportacao");
      exportarListaDeComprasEmPdf(itens, categorias);
      showSuccess('PDF gerado');
    } catch (erro) {
      registrarDegradacao({
        modulo: "ManipuladoresDaAplicacao",
        mensagem: "Falha ao gerar o PDF da lista.",
        causa: erro,
      });
      showError('Erro ao gerar PDF');
    }
  }, [itens, categorias, showInfo, showSuccess, showError]);

  const handleCopyCode = useCallback(async () => {
    if (!idDaSala) return;
    try {
      await navigator.clipboard.writeText(idDaSala);
      showSuccess(`Código ${idDaSala} copiado`);
    } catch (erro) {
      registrarDegradacao({
        modulo: "ManipuladoresDaAplicacao",
        mensagem: "Falha ao copiar o código da sala.",
        causa: erro,
      });
      showError('Não foi possível copiar');
    }
  }, [idDaSala, showSuccess, showError]);

  const handleFinalizeMonth = async (
    onOverwrite: (record: import('@/tipos').RegistroDoHistorico) => void,
    onSetClear: (data: { monthName: string }) => void,
    monthKey?: string,
  ) => {
    const r = await list.finalizarMesAtual({ monthKey });
    if (r.kind === 'future') {
      showInfo('Não é possível finalizar um mês futuro');
    } else if (r.kind === 'empty') {
      showInfo('Adicione itens antes de finalizar');
    } else if (r.kind === 'pending_items') {
      showError(`Marque ${r.pendingCount} ${r.pendingCount === 1 ? 'item como comprado' : 'itens como comprados'} antes de fechar o mês`);
    } else if (r.kind === 'exists') {
      onOverwrite(r.record);
    } else if (r.kind === 'saved') {
      onSetClear({ monthName: r.record.monthName });
    } else if (r.kind === 'overwritten') {
      onSetClear({ monthName: r.record.monthName });
    } else if (r.kind === 'error') {
      // O aviso de erro ja foi mostrado por useGestaoDoHistorico
    }
  };

  const handleConfirmOverwrite = async () => {
    const r = await list.finalizarMesAtual({ force: true });
    if (r.kind === 'overwritten') {
      showSuccess(`${r.record.monthName} sobrescrito`);
    } else if (r.kind === 'error') {
      // O aviso de erro ja foi mostrado
    }
  };

  const handleConfirmClearAfterFinalize = async () => {
    await list.limparTudo();
    showSuccess('Lista limpa para o novo mês');
  };

  const handleRemoveHistoryRecord = useCallback((_id: string) => {
    removerRegistroDoHistorico(_id);
    showSuccess('Registro removido');
  }, [removerRegistroDoHistorico, showSuccess]);

  const handleResetCustomCategories = useCallback(() => {
    redefinirCategoriasCustomizadas();
    redefinirPreferencias();
    showSuccess('Preferências de categoria resetadas');
  }, [redefinirCategoriasCustomizadas, redefinirPreferencias, showSuccess]);

  const handleRemoveCategory = useCallback((id: string) => {
    removerCategoria(id);
    showSuccess('Categoria removida');
  }, [removerCategoria, showSuccess]);

  const onRequestRemove = useCallback(() => {}, []);

  const itemHandlers = useMemo(() => ({
    onToggleBought: list.alternarComprado,
    onToggleSkip: list.alternarIgnorado,
    onUpdateQty: list.atualizarQuantidade,
    onRemove: list.removerItem,
    onRequestRemove,
    onChangeCategory: list.definirCategoriaDoItem,
    onUpdatePrice: list.atualizarPreco,
    onUpdateName: list.atualizarNomeDoItem,
  }), [
    list.alternarComprado,
    list.alternarIgnorado,
    list.atualizarQuantidade,
    list.removerItem,
    list.definirCategoriaDoItem,
    list.atualizarPreco,
    list.atualizarNomeDoItem,
    onRequestRemove,
  ]);

  return {
    handleAdd,
    handleConfirmReset,
    handleCreateCategory,
    handleConfirmRemove,
    handleExportPDF,
    handleCopyCode,
    handleFinalizeMonth,
    handleConfirmOverwrite,
    handleConfirmClearAfterFinalize,
    handleRemoveHistoryRecord,
    handleResetCustomCategories,
    handleRemoveCategory,
    itemHandlers,
  };
}
