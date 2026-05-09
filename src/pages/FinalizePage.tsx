import { useParams } from 'react-router-dom';
import { formatBRL } from '@/utils/formatting/formatCurrency';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useFeedbackToast } from '@/hooks/useFeedbackToast';
import { CheckCircle, ChevronLeft } from 'lucide-react';

/**
 * FinalizePage - Tela dedicada ao fechamento mensal.
 * 
 * Responsabilidade:
 * - Renderizar resumo financeiro atual (via list.stats)
 * - Renderizar histórico mensal existente (via list.history)
 * - Permitir finalizar o mês com contexto completo
 * - Exibir comparação com último mês fechado
 * 
 * Rota: /room/:roomId/finalize (ou acessível via navegação)
 */
export default function FinalizePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { showToast } = useFeedbackToast();
  
  // Hook usado diretamente (não dentro de useEffect)
  const list = useShoppingList({
    onError: (error: string) => showToast(error, 'error'),
    onSuccess: (message: string) => showToast(message),
  });

  // Se ainda estiver inicializando, mostrar loading
  if (list.isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  // Se não tem sala, redirecionar ou mostrar mensagem
  if (!list.sharedListId) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">Nenhuma sala encontrada</p>
          <a href="/" className="text-primary hover:underline text-sm mt-2 block">
            Voltar para página inicial
          </a>
        </div>
      </div>
    );
  }

  // Calcular comparação com último mês
  const lastMonth = list.history.length > 0 ? list.history[list.history.length - 1] : null;
  let comparison = null;
  
  if (lastMonth && list.history.length > 0) {
    const currentSpent = list.stats.spent;
    const lastSpent = lastMonth.totalSpent;
    const diff = currentSpent - lastSpent;
    const pctDiff = lastSpent > 0 ? ((diff / lastSpent) * 100).toFixed(0) : '0';
    
    comparison = {
      spent: currentSpent,
      lastSpent,
      diff,
      pctDiff: pctDiff,
      isIncrease: diff > 0,
      isDecrease: diff < 0,
    };
  }

  const currentMonthName = new Date().toLocaleDateString('pt-BR', { 
    month: 'long', 
    year: 'numeric' 
  }).charAt(0).toUpperCase() + new Date().toLocaleDateString('pt-BR', { 
    month: 'long', 
    year: 'numeric' 
  }).slice(1);

  return (
    <div className="min-h-screen bg-background">
      {/* Header contextual com mês atual */}
      <header className="px-6 py-8 border-b bg-card">
        <div className="flex items-center gap-2 mb-4">
          <ChevronLeft className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Fechamento de {currentMonthName}
          </h1>
        </div>
        <p className="text-muted-foreground">
          Resumo financeiro e histórico para confirmação do encerramento do mês
        </p>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8 space-y-8">
        {/* Resumo Financeiro Atual */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">Resumo do Mês Atual</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="text-sm text-muted-foreground">Total Gasto</div>
              <div className="text-3xl font-bold mt-2 text-foreground">{formatBRL(list.stats.spent)}</div>
            </div>
            
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="text-sm text-muted-foreground">Total Projetado</div>
              <div className="text-3xl font-bold mt-2 text-emerald-600">{formatBRL(list.stats.projected)}</div>
            </div>

            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="text-sm text-muted-foreground">Carrinho (Items)</div>
              <div className="text-3xl font-bold mt-2">{list.stats.total}</div>
            </div>
          </div>

          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-muted-foreground">Comprados</div>
                <div className="text-xl font-semibold mt-1 text-emerald-600">{list.stats.bought}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Pendentes</div>
                <div className="text-xl font-semibold mt-1">{list.stats.pending}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Ignorados</div>
                <div className="text-xl font-semibold mt-1">{list.stats.skip}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Progresso</div>
                <div className="text-xl font-semibold mt-1">{list.stats.progress}%</div>
              </div>
            </div>
          </div>
        </section>

        {/* Comparação Financeira (se houver histórico) */}
        {comparison && (
          <section className="space-y-4">
            <h2 className="text-2xl font-semibold tracking-tight">Comparação com Mês Anterior</h2>
            
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="text-muted-foreground">
                  <span className="block text-sm">Gasto deste mês</span>
                  <span className="block text-2xl font-semibold">{formatBRL(comparison.spent)}</span>
                </div>
                
                <div className="text-center w-32">
                  <span className={`block text-3xl font-bold ${
                    comparison.isIncrease ? 'text-red-500' : 
                    comparison.isDecrease ? 'text-emerald-600' : 'text-muted-foreground'
                  }`}>
                    {comparison.isIncrease ? '+' : ''}{comparison.pctDiff}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    vs {lastMonth?.monthName}
                  </span>
                </div>
                
                <div className="text-right">
                  <span className="block text-sm text-muted-foreground">Mês anterior</span>
                  <span className="block text-xl font-semibold">{formatBRL(comparison.lastSpent)}</span>
                </div>
              </div>
              
              {comparison.isIncrease && (
                <p className="mt-4 text-sm text-red-600">
                  ⚠️ Seu gasto aumentou {Math.abs(comparison.diff).toLocaleString('pt-BR')} 
                  ({comparison.pctDiff}%) em relação ao mês passado.
                </p>
              )}
              
              {comparison.isDecrease && (
                <p className="mt-4 text-sm text-emerald-600">
                  ✅ Economia! Você gastou {Math.abs(comparison.diff).toLocaleString('pt-BR')} 
                  ({comparison.pctDiff}%) a menos que no mês passado.
                </p>
              )}
            </div>
          </section>
        )}

        {/* Histórico dos Meses Anteriores */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">Histórico dos Meses Anteriores</h2>
          
          {list.history.length === 0 ? (
            <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">
              <CheckCircle className="mx-auto h-12 w-12 mt-4 text-muted-foreground opacity-50" />
              <p className="mt-4">Nenhum mês finalizado ainda.</p>
              <p className="text-sm mt-1">Use "Finalizar Mês" para começar seu histórico.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {list.history.map((record) => (
                <div 
                  key={record.id} 
                  className="rounded-xl border bg-card p-5 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{record.id}</div>
                      <div className="text-lg font-semibold capitalize mt-1">{record.monthName}</div>
                      {record.topCategoryName && (
                        <div className="text-xs text-emerald-600 mt-1">
                          🏆 Maior gasto: {record.topCategoryName}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-emerald-600">{formatBRL(record.totalSpent)}</div>
                      <div className="text-xs text-muted-foreground">{record.itemsCount} itens • {formatBRL(record.totalProjected)} projetado</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Ações de Fechamento */}
        <section className="border-t pt-8">
          <h2 className="text-2xl font-semibold tracking-tight mb-6">Confirmar Fechamento</h2>
          
          <div className="rounded-xl border bg-card p-6 space-y-6">
            <div className="space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-emerald-600" />
                O que acontecerá?
              </h3>
              <ul className="space-y-2 ml-7 text-sm text-muted-foreground">
                <li>• Um snapshot do mês atual será salvo no histórico</li>
                <li>• Todos os itens retornarão ao status "Pendente"</li>
                <li>• O mês atual não pode ser editado (apenas visualizado no histórico)</li>
                <li>• Você pode finalizar meses passados também</li>
              </ul>
            </div>

            <div className="flex gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={() => {
                  const result = list.finalizeCurrentMonth();
                  if (result.kind === 'exists') {
                    // Permite sobrescrever ou mostra modal
                    showToast('Mês já finalizado', 'info');
                  } else {
                    showToast('Mês finalizado com sucesso!', 'success');
                  }
                }}
                className="flex-1 rounded-lg bg-primary px-6 py-3 text-primary-foreground hover:bg-primary/90 transition-colors font-medium shadow-sm"
              >
                Finalizar Mês
              </button>
              
              <button
                type="button"
                onClick={() => {
                  // Retornar à lista ou view anterior
                  window.history.back();
                }}
                className="rounded-lg px-6 py-3 text-foreground hover:bg-muted transition-colors font-medium"
              >
                Cancelar
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
