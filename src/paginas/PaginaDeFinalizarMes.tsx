import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import { useListaDeCompras } from '@/ganchos/nucleo/useListaDeCompras';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { CheckCircle, ChevronLeft } from 'lucide-react';
import TelaDeHistorico from '@/componentes/TelaDeHistorico/TelaDeHistorico';
import { PainelDeNotasFiscais } from '@/componentes/PainelDeNotasFiscais/PainelDeNotasFiscais';
import { useComprasPreservadas } from '@/ganchos/modelos/useComprasPreservadas';
import { useEstimativaLista } from '@/ganchos/calculados/useEstimativaLista';
import { useTrazerItensParaLista } from '@/ganchos/itens/useTrazerItensParaLista';
import { TotalEstimadoLista } from '@/componentes/TotalEstimadoLista/TotalEstimadoLista';
import { calcularProjetadoComEstimativa } from '@/servicos/analises/estimativaDaLista';

/**
 * PaginaDeFinalizarMes - Tela dedicada ao fechamento mensal.
 * 
 * Responsabilidade:
 * - Renderizar resumo financeiro atual (via list.estatisticas)
 * - Renderizar histórico mensal existente (via list.historico)
 * - Permitir finalizar o mês com contexto completo
 * - Exibir comparação com último mês fechado
 * 
 * Rota: /room/:roomId/finalize (ou acessível via navegação)
 */
export default function PaginaDeFinalizarMes() {
  const { showToast } = useAvisoSuperior();
  const { roomId } = useParams<{ roomId: string }>();
  const requestedRoomId = roomId?.trim().toUpperCase();

  // Lambdas inline a cada render invalidavam o memo de useListaDeCompras
  // (os callbacks são dependências — estáveis = memo preservado).
  const aoErro = useCallback((mensagem: string) => showToast(mensagem, 'erro'), [showToast]);
  const aoSucesso = useCallback((mensagem: string) => showToast(mensagem), [showToast]);

  // Hook usado diretamente (não dentro de useEffect)
  const list = useListaDeCompras({ onError: aoErro, onSuccess: aoSucesso });
  const comprasPreservadas = useComprasPreservadas(list);
  const estimativaDaLista = useEstimativaLista({
    itens: list.itens,
    historico: list.historico,
    apelidos: comprasPreservadas.apelidos,
    idDaSala: list.idDaSala,
  });
  const trazerItensParaLista = useTrazerItensParaLista({
    idDaSala: list.idDaSala,
    itensDaLista: list.itens,
    apelidos: comprasPreservadas.apelidos,
  });
  const projetadoComEstimativa = useMemo(
    () => calcularProjetadoComEstimativa({ itens: list.itens, estimativa: estimativaDaLista }),
    [list.itens, estimativaDaLista],
  );

  // Se ainda estiver inicializando, mostrar loading
  if (list.estaInicializando) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  // Se não tem sala, redirecionar ou mostrar mensagem
  if (!list.idDaSala) {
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

  if (requestedRoomId !== list.idDaSala) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <h1 className="text-xl font-semibold">Abra a sala antes de finalizar</h1>
          <p className="text-muted-foreground">O código deste link não corresponde à sua sala ativa.</p>
          <Link to={`/join/${encodeURIComponent(requestedRoomId ?? '')}`} className="block text-primary hover:underline">
            Abrir sala do link
          </Link>
          <Link to="/" className="block text-primary hover:underline">Voltar para minha lista</Link>
        </div>
      </main>
    );
  }

  // Calcular comparação com último mês
  const lastMonth = list.historico.length > 0 ? list.historico[list.historico.length - 1] : null;
  let comparison = null;
  
  if (lastMonth && list.historico.length > 0) {
    const currentSpent = list.estatisticas.spent;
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
      {/* Cabecalho contextual com mês atual */}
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
        <PainelDeNotasFiscais
          key={list.idDaSala}
          compras={comprasPreservadas.compras}
          historico={list.historico}
          apelidos={comprasPreservadas.apelidos}
          ocupado={comprasPreservadas.ocupado || list.estaCarregando || list.estaFinalizando}
          aoRegistrarNota={comprasPreservadas.registrarNota}
          aoReutilizarCopia={comprasPreservadas.reutilizarCopia}
          aoAlterarCorrespondencia={comprasPreservadas.alterarCorrespondencia}
          aoEsquecerApelido={comprasPreservadas.esquecerApelido}
        />
        {/* Resumo Financeiro Atual */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">Resumo do Mês Atual</h2>

          <TotalEstimadoLista estimativa={estimativaDaLista} />
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="text-sm text-muted-foreground">Total Gasto</div>
              <div className="text-3xl font-bold mt-2 text-foreground">{formatarMoeda(list.estatisticas.spent)}</div>
            </div>
            
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="text-sm text-muted-foreground">Total Projetado</div>
              <div className="text-3xl font-bold mt-2 text-emerald-600">
                {projetadoComEstimativa.projetadoEstimado > 0 ? "≈ " : ""}
                {formatarMoeda(projetadoComEstimativa.projetadoTotal)}
              </div>
              {projetadoComEstimativa.projetadoEstimado > 0 && (
                <div className="text-xs text-muted-foreground mt-2">
                  inclui ≈ {formatarMoeda(projetadoComEstimativa.projetadoEstimado)} estimado
                  {" "}em {projetadoComEstimativa.itensEstimados}{" "}
                  {projetadoComEstimativa.itensEstimados === 1 ? "item" : "itens"} sem preço
                </div>
              )}
            </div>

            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="text-sm text-muted-foreground">Carrinho (Items)</div>
              <div className="text-3xl font-bold mt-2">{list.estatisticas.total}</div>
            </div>
          </div>

          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-muted-foreground">Comprados</div>
                <div className="text-xl font-semibold mt-1 text-emerald-600">{list.estatisticas.bought}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Pendentes</div>
                <div className="text-xl font-semibold mt-1">{list.estatisticas.pending}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Ignorados</div>
                <div className="text-xl font-semibold mt-1">{list.estatisticas.skip}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Progresso</div>
                <div className="text-xl font-semibold mt-1">{list.estatisticas.progress}%</div>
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
                  <span className="block text-2xl font-semibold">{formatarMoeda(comparison.spent)}</span>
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
                  <span className="block text-xl font-semibold">{formatarMoeda(comparison.lastSpent)}</span>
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

        {/* Histórico dos Meses Anteriores - Usando componente TelaDeHistorico */}
        <TelaDeHistorico
          history={list.historico}
          onRemoveRecord={list.ehDono ? list.removerRegistroDoHistorico : undefined}
          apelidos={comprasPreservadas.apelidos}
          ocupado={comprasPreservadas.ocupado}
          aoAlterarCorrespondencia={comprasPreservadas.alterarCorrespondencia}
          aoEsquecerApelido={comprasPreservadas.esquecerApelido}
          aoTrazerItens={trazerItensParaLista}
        />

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
                <li>• A lista atual será mantida</li>
                <li>• Se o mês já estiver salvo, o registro anterior será preservado</li>
                <li>• Para escolher outro período ou sobrescrever, use "Salvar Mês" na lista</li>
              </ul>
            </div>

            <div className="flex gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={async () => {
                  const result = await list.finalizarMesAtual();
                  if (result.kind === 'exists') {
                    showToast('Mês já finalizado', 'informacao');
                  } else if (result.kind === 'saved' || result.kind === 'overwritten') {
                    showToast('Mês finalizado com sucesso!', 'sucesso');
                  } else if (result.kind === 'pending_items') {
                    showToast(`Resolva os ${result.pendingCount} itens pendentes antes de finalizar.`, 'aviso');
                  } else if (result.kind === 'empty') {
                    showToast('Adicione itens antes de finalizar.', 'aviso');
                  } else if (result.kind === 'future') {
                    showToast('Não é possível finalizar um mês futuro.', 'aviso');
                  } else if (result.kind === 'error') {
                    showToast(result.error, 'erro');
                  }
                }}
                disabled={list.estaFinalizando}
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
