import { useCallback, useMemo } from 'react';
import type { Item, Categoria } from '@/tipos';
import type { ResultadoDaListaDeCompras } from '@/componentes/AplicacaoDeCompras/tipos';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';

export function useShoppingAppHandlers(list: ResultadoDaListaDeCompras) {
  const { showToast } = useAvisoSuperior();
  const avisarSucesso = useCallback((mensagem: string) => { showToast(mensagem, 'sucesso'); }, [showToast]);
  const avisarErro = useCallback((mensagem: string) => { showToast(mensagem, 'erro'); }, [showToast]);
  const avisarInformacao = useCallback((mensagem: string) => { showToast(mensagem, 'informacao'); }, [showToast]);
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
      avisarSucesso(`+1 ${r.item.name}`);
    } else if (r.kind === 'added') {
      const cat = categorias.find((c: Categoria) => c.id === r.categoryId);
      const catName = cat?.name ?? r.categoryId;
      avisarSucesso(`${r.item.name} adicionado em ${catName}`);
    }
    return r;
  }, [adicionarItem, categorias, avisarSucesso]);

  const handleConfirmReset = async () => {
    await list.redefinirTudo();
    avisarSucesso('Lista zerada');
  };

  const handleCreateCategory = (name: string) => {
    const id = list.adicionarCategoria(name);
    if (id) {
      avisarSucesso('Categoria criada');
      return true;
    }
    return false;
  };

  const handleConfirmRemove = (item: Item | null) => {
    if (item) {
      list.removerItem(item.id);
      avisarSucesso(`${item.name} removido`);
    }
  };

  const handleExportPDF = useCallback(async () => {
    if (itens.length === 0) {
      avisarInformacao('Adicione itens antes de exportar');
      return;
    }
    try {
      // Dynamic import: jspdf+autotable (~110–125 kB gzip) sai do chunk
      // da sala e só carrega quando o usuário clica em exportar.
      const { exportarListaDeComprasEmPdf } = await import("@/servicos/analises/exportacao");
      exportarListaDeComprasEmPdf(itens, categorias);
      avisarSucesso('PDF gerado');
    } catch (erro) {
      registrarDegradacao({
        modulo: "ManipuladoresDaAplicacao",
        mensagem: "Falha ao gerar o PDF da lista.",
        causa: erro,
      });
      avisarErro('Erro ao gerar PDF');
    }
  }, [itens, categorias, avisarInformacao, avisarSucesso, avisarErro]);

  const handleCopyCode = useCallback(async () => {
    if (!idDaSala) return;
    try {
      await navigator.clipboard.writeText(idDaSala);
      avisarSucesso(`Código ${idDaSala} copiado`);
    } catch (erro) {
      registrarDegradacao({
        modulo: "ManipuladoresDaAplicacao",
        mensagem: "Falha ao copiar o código da sala.",
        causa: erro,
      });
      avisarErro('Não foi possível copiar');
    }
  }, [idDaSala, avisarSucesso, avisarErro]);

  const handleFinalizeMonth = async (
    onOverwrite: (record: import('@/tipos').RegistroDoHistorico) => void,
    onSetClear: (data: { monthName: string }) => void,
    monthKey?: string,
  ) => {
    const r = await list.finalizarMesAtual({ monthKey });
    if (r.kind === 'future') {
      avisarInformacao('Não é possível finalizar um mês futuro');
    } else if (r.kind === 'empty') {
      avisarInformacao('Adicione itens antes de finalizar');
    } else if (r.kind === 'pending_items') {
      avisarErro(`Marque ${r.pendingCount} ${r.pendingCount === 1 ? 'item como comprado' : 'itens como comprados'} antes de fechar o mês`);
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
      avisarSucesso(`${r.record.monthName} sobrescrito`);
    } else if (r.kind === 'error') {
      // O aviso de erro ja foi mostrado
    }
  };

  const handleConfirmClearAfterFinalize = async () => {
    await list.limparTudo();
    avisarSucesso('Lista limpa para o novo mês');
  };

  const handleRemoveHistoryRecord = useCallback((_id: string) => {
    removerRegistroDoHistorico(_id);
    avisarSucesso('Registro removido');
  }, [removerRegistroDoHistorico, avisarSucesso]);

  const handleResetCustomCategories = useCallback(() => {
    redefinirCategoriasCustomizadas();
    redefinirPreferencias();
    avisarSucesso('Preferências de categoria resetadas');
  }, [redefinirCategoriasCustomizadas, redefinirPreferencias, avisarSucesso]);

  const handleRemoveCategory = useCallback((id: string) => {
    removerCategoria(id);
    avisarSucesso('Categoria removida');
  }, [removerCategoria, avisarSucesso]);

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
    onAlternarCompradoDaCategoria: list.alternarCompradoDaCategoria,
  }), [
    list.alternarComprado,
    list.alternarIgnorado,
    list.atualizarQuantidade,
    list.removerItem,
    list.definirCategoriaDoItem,
    list.atualizarPreco,
    list.atualizarNomeDoItem,
    list.alternarCompradoDaCategoria,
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
