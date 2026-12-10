import { Suspense, useCallback, useEffect, useRef, useState, Component, type ReactNode, type ErrorInfo } from 'react';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { useIntegridadeDeSessao } from '@/contextos/ContextoDeIntegridadeDeSessao';
import { ModalDeSessaoEncerrada } from '@/componentes/ModalDeSessaoEncerrada/ModalDeSessaoEncerrada';
import { ModalDePreviaEmLote } from '@/componentes/ModalDePreviaEmLote/ModalDePreviaEmLote';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import { ErroDeAplicacao } from '@/servicos/erros/erros';
import BarraLateral from '@/componentes/BarraLateral/BarraLateral';
import { ModalDeNomeDeExibicao } from '@/componentes/ModalDeNomeDeExibicao/ModalDeNomeDeExibicao';
import { DialogoCriarOuEntrarNaSala } from '@/componentes/DialogoCriarOuEntrarNaSala/DialogoCriarOuEntrarNaSala';
import { TelaDeIniciacao } from '@/componentes/TelaDeIniciacao/TelaDeIniciacao';
import { useListaDeCompras } from '@/ganchos/nucleo/useListaDeCompras';
import { useShoppingAppState } from '@/componentes/AplicacaoDeCompras/useEstadoDaAplicacao';
import { useShoppingAppHandlers } from '@/componentes/AplicacaoDeCompras/useManipuladoresDaAplicacao';
import { AplicacaoDeComprasModais } from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasModais';
import { AplicacaoDeComprasLista } from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasLista';
import { AplicacaoDeComprasRelatorio } from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasRelatorio';
import {
  AplicacaoDeComprasFinalizacao,
  AplicacaoDeComprasAno,
  AplicacaoDeComprasConfiguracoes,
} from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasVistas';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/componentes/ui/alert-dialog';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import type { SegmentoDeItem } from '@/biblioteca/detectarSegmentosDeItem';
import { montarResumoDoLote } from '@/componentes/AplicacaoDeCompras/resumoDoLote';
import { useComprasPreservadas } from '@/ganchos/modelos/useComprasPreservadas';
import { PainelDeNotasFiscais } from '@/componentes/PainelDeNotasFiscais/PainelDeNotasFiscais';
import { TelaDeParticipantes } from '@/componentes/TelaDeParticipantes/TelaDeParticipantes';
import type { DadosDaNfce } from '@/servicos/nfce/tipos';
import { useImportacaoEmLote } from '@/ganchos/itens/useImportacaoEmLote';
import { useEstimativaLista } from '@/ganchos/calculados/useEstimativaLista';
import { selecionarAplicacoesDeEstimativa } from '@/servicos/analises/estimativaDaLista';
import styles from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras.module.css';
import { aoAtualizarDicionario } from "@/servicos/semantico/dicionario";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import { enriquecerItemDoDicionario } from "@/servicos/semantico/gravacaoDeRetorno";
import { carregarPreguizosamente } from "@/utilitarios/carregarPreguizosamente";
import { useAutenticacao } from "@/biblioteca/useAutenticacao";
import { useRecuperacaoDoPerfil } from "@/ganchos/modelos/useRecuperacaoDoPerfil";
import { usePresencaNaLista } from "@/ganchos/ui/usePresencaNaLista";
import { ReceberPerfilDeOutroAparelho } from "@/componentes/TransferenciaDePerfil/TransferenciaDePerfil";

const ScannerDeNfce = carregarPreguizosamente(async () => {
  const modulo = await import('@/componentes/ScannerDeNfce/ScannerDeNfce');
  return { default: modulo.ScannerDeNfce };
});

// Referências vazias de módulo: os `?? []` inline criavam um array novo a
// cada render de um modal que recebe memo/efeito por prop — a referência
// única evita o churn (prop vazia é imutável, não precisa de nova).
const SEGMENTOS_EM_LOTE_VAZIOS: SegmentoDeItem[] = [];

class LazyModalBoundary extends Component<{ children: ReactNode; name: string }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[LazyModalBoundary:${this.props.name}] Falha ao carregar o modal:`, error, info);
  }
  render() { return this.state.hasError ? null : this.props.children; }
}

export default function AplicacaoDeCompras() {
  const { showToast } = useAvisoSuperior();
  const { endSession, resetSession, session } = useIntegridadeDeSessao();
  const { user } = useAutenticacao();
  const state = useShoppingAppState();
  const avisarFalha = useCallback((mensagem: string) => showToast(mensagem, 'erro'), [showToast]);
  const list = useListaDeCompras({ onSessionEnd: endSession, onError: avisarFalha });
  const recuperacao = useRecuperacaoDoPerfil((apelido) => {
    if (apelido) list.definirNomeDeExibicao(apelido);
    resetSession();
    showToast("Perfil recuperado. Suas salas estão disponíveis no VapoList.", "sucesso");
  });
  const definirVista = state.views.set;
  const definirBarraLateralAberta = state.sidebar.setOpen;
  const importLockRef = useRef(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [estaSaindo, definirEstaSaindo] = useState(false);
  const [clearAllItemsOpen, setClearAllItemsOpen] = useState(false);
  // Fora do Sheet: o diálogo de sala vive no nível da aplicação — dentro do
  // SheetContent ele ficava atrás do overlay do menu (z-50 vs z-[100]/z-[102])
  // e nunca aparecia.
  const [dialogoNovaSalaAberto, setDialogoNovaSalaAberto] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [batchSegments, setBatchSegments] = useState<SegmentoDeItem[] | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [guardarCopia, definirGuardarCopia] = useState(false);
  // Guarda QUAL sala já teve a nota lida nesta rodada de compras. Enquanto a
  // lista está terminada e a nota ainda não foi lida, o botão Escanear ganha o
  // destaque elétrico; qualquer item novo volta a deixar a lista incompleta e
  // limpa a marca (ver efeito abaixo), para a próxima rodada poder destacar de novo.
  const [idDaSalaComNotaRegistrada, definirIdDaSalaComNotaRegistrada] = useState<string | null>(null);
  const comprasPreservadas = useComprasPreservadas(list);
  const estimativaDaLista = useEstimativaLista({
    itens: list.itens,
    historico: list.historico,
    apelidos: comprasPreservadas.apelidos,
    idDaSala: list.idDaSala,
  });
  usePresencaNaLista(list.idDaSala, list.idDoDono, state.views.isList && session.status === "active" &&
    !state.sidebar.open && !scannerOpen && !comprasPreservadas.leitura && !list.estaCarregando &&
    list.estaOnline && Boolean(list.nomeDeExibicao));

  // Referencias estaveis para handleBulkImportItem: evita closure obsoleto
  const sharedListIdRef = useRef(list.idDaSala);
  sharedListIdRef.current = list.idDaSala;
  const itemsRef = useRef(list.itens);
  itemsRef.current = list.itens;

  const handleOpenScanner = () => {
    if (!comprasPreservadas.ocupado) setScannerOpen(true);
  };

  // Um item novo (ou desmarcado) reabre a rodada: a marca da nota lida não
  // pode impedir o destaque quando a lista terminar de novo.
  useEffect(() => {
    if (list.estatisticas.pending > 0 && idDaSalaComNotaRegistrada === list.idDaSala) {
      definirIdDaSalaComNotaRegistrada(null);
    }
  }, [list.idDaSala, list.estatisticas.pending, idDaSalaComNotaRegistrada]);

  const aguardandoLeituraDaNota = list.estatisticas.total > 0
    && list.estatisticas.pending === 0
    && idDaSalaComNotaRegistrada !== list.idDaSala;

  const handleQRScan = (dados: DadosDaNfce): void => {
    definirGuardarCopia(false);
    setScannerOpen(false);
    comprasPreservadas.receberLeitura(dados);
  };

  // Aplicar estimativas: gesto explícito do usuário. O valor aplicado vira
  // preço REAL do item (editável na hora); se ele ajustar, o novo valor é o
  // que entra no histórico. Se não ajustar/all, a próxima nota fiscal da
  // compra alimenta a base do mesmo jeito — a estimativa continua derivada,
  // nunca persistida como "estimativa" no documento.
  const handleAplicarEstimativas = useCallback(() => {
    const aplicacoes = selecionarAplicacoesDeEstimativa({ itens: list.itens, estimativa: estimativaDaLista });
    if (!aplicacoes.length) return;
    for (const aplicacao of aplicacoes) list.atualizarPreco(aplicacao.itemId, aplicacao.precoUnitario);
    showToast(
      `${aplicacoes.length} ${aplicacoes.length === 1 ? 'preço estimado aplicado' : 'preços estimados aplicados'}. Ajuste se o valor estiver errado.`,
      'sucesso',
    );
  }, [list, estimativaDaLista, showToast]);

  const handlers = useShoppingAppHandlers(list);

  // Semantic write-back: quando o dicionário é atualizado, aplica enrichment aos itens
  useEffect(() => {
    const listId = sharedListIdRef.current;
    if (!listId) return;
    const unsub = aoAtualizarDicionario((entry) => {
      const fp = entry.canonicalFingerprint;
      const currentItems = itemsRef.current;
      for (const item of currentItems) {
        const itemFp = gerarFingerprintComoTexto(item.name);
        if (itemFp === fp) {
        enriquecerItemDoDicionario(item, entry, listId).then((res) => {
          if (res.applied) {
            /* enrichment applied silently */
          } else if (res.reason) {
            // O gravador recusou o retorno ("sem_alteracoes" é o caso normal).
            registrarDegradacao({
              modulo: "AplicacaoDeCompras",
              mensagem: `O retorno do dicionário não foi gravado no item "${item.name}" (${res.reason}).`,
              chave: "gravacao-do-retorno-recusada",
            });
          }
        }).catch((erro) => registrarDegradacao({
          modulo: "AplicacaoDeCompras",
          mensagem: `A gravação do retorno do dicionário falhou no item "${item.name}".`,
          causa: erro,
          chave: "gravacao-do-retorno-recusada",
        }));
        }
      }
    });
    return unsub;
  }, []);

  const handleBulkImportItem = useImportacaoEmLote({
    idDaSalaRef: sharedListIdRef,
    itensRef: itemsRef,
    travaDeImportacaoRef: importLockRef,
  });

  const handleConfirmDelete = async () => {
    const ok = await list.apagarSala();
    if (ok) {
      list.sairDaSala();
    }
  };

  const handleConfirmLeave = async (): Promise<void> => {
    definirEstaSaindo(true);
    try {
      await list.desvincularDaSala();
      setLeaveDialogOpen(false);
    } catch (erro) {
      registrarDegradacao({ modulo: "AplicacaoDeCompras", mensagem: "Falha ao sair da lista.", causa: erro });
      avisarFalha(erro instanceof ErroDeAplicacao ? erro.message : "Não foi possível sair da lista.");
    } finally {
      definirEstaSaindo(false);
    }
  };

  const handleConfirmClearAll = async () => {
    await list.limparTudo();
    setClearAllItemsOpen(false);
  };

  const handleCreateRoom = async () => {
    if (isCreating) return;
    setIsCreating(true);
    try {
      await list.criarSala();
    } catch (err) {
      console.error("[Sala] Falha ao criar a sala:", err);
      showToast("Erro ao criar lista", "erro");
    } finally {
      setIsCreating(false);
    }
  };

  /**
   * Troca de sala dentro da SPA: o estado transitório da sala anterior não
   * pode atravessar a fronteira (modais de lote/NFC-e, consulta pendente).
   * O snapshot em si é re-assinado pelo `useSincronizacaoFirebase` quando o
   * id muda, e ele já zera o que é da sala.
   */
  const prepararTrocaDeSala = useCallback(() => {
    definirVista('list');
    definirBarraLateralAberta(false);
    setBatchSegments(null);
    setScannerOpen(false);
    setClearAllItemsOpen(false);
    setDeleteDialogOpen(false);
    setLeaveDialogOpen(false);
  }, [definirVista, definirBarraLateralAberta]);

  const trocarDeSala = list.trocarDeSala;
  const criarSala = list.criarSala;
  const entrarNaSala = list.entrarNaSala;
  const idDaSalaAtual = list.idDaSala;

  const handleSwitchRoom = useCallback((idDaSala: string) => {
    if (idDaSala !== idDaSalaAtual) trocarDeSala(idDaSala);
    prepararTrocaDeSala();
  }, [idDaSalaAtual, trocarDeSala, prepararTrocaDeSala]);

  const handleCreateRoomWithLabel = useCallback(async (rotulo?: string) => {
    await criarSala(rotulo);
    prepararTrocaDeSala();
  }, [criarSala, prepararTrocaDeSala]);

  const handleJoinRoom = async (code: string) => {
    if (isJoining) return;
    setIsJoining(true);
    try {
      await list.entrarNaSala(code);
      showToast("Conectado à sala", "sucesso");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao entrar na sala";
      registrarDegradacao({
        modulo: "AplicacaoDeCompras",
        mensagem: "Falha ao entrar na sala.",
        causa: err,
      });
      showToast(message, "erro");
    } finally {
      setIsJoining(false);
    }
  };

  /**
   * Entrada pelo diálogo do menu lateral: o ERRO é propagado (o diálogo
   * exibe a causa em PT-BR e registra a degradação), diferente do
   * `handleJoinRoom`, que avisa por toast porque vem da tela de iniciação.
   */
  const handleEnterRoom = useCallback(async (codigo: string) => {
    await entrarNaSala(codigo);
    prepararTrocaDeSala();
    showToast("Conectado à sala", "sucesso");
  }, [entrarNaSala, prepararTrocaDeSala, showToast]);

  /**
   * O diálogo de sala é montado fora do menu lateral: abrir o diálogo com o
   * menu ainda aberto deixava o Dialog (z-50) atrás do Sheet (z-[100]/z-[102])
   * — invisível para o usuário. Fechar o menu antes revela o diálogo no nível
   * da aplicação.
   */
  const handleAbrirDialogoNovaSala = useCallback(() => {
    definirBarraLateralAberta(false);
    setDialogoNovaSalaAberto(true);
  }, [definirBarraLateralAberta]);

  const handleMultiDetect = useCallback((segments: SegmentoDeItem[]) => {
    setBatchSegments(segments);
  }, []);

  const handleBatchConfirm = useCallback(async (items: ItemAnalisado[]) => {
    // Cada situação é contada: o resumo denuncia os itens que a validação
    // financeira recusou, em vez de contar tudo como importado (bug antigo
    // do resumo do lote).
    let importados = 0;
    let mesclados = 0;
    let recusados = 0;
    for (const [indice, item] of items.entries()) {
      try {
        const situacao = await handleBulkImportItem(item, indice);
        if (situacao === "importado") importados++;
        else if (situacao === "mesclado") mesclados++;
        else recusados++;
      } catch (erro) {
        // A falha de um item não interrompe o lote: o resumo avisa o usuário.
        registrarDegradacao({
          modulo: "AplicacaoDeCompras",
          mensagem: "Falha ao importar um item do lote.",
          causa: erro,
        });
        recusados++;
      }
    }
    const resumo = montarResumoDoLote({ importados, mesclados, recusados });
    if (resumo) {
      showToast(resumo.texto, resumo.tipo, 4000);
    }
    setBatchSegments(null);
  }, [handleBulkImportItem, showToast]);

  const handleBatchCancel = useCallback(() => {
    setBatchSegments(null);
  }, []);

  if (list.estaInicializando) {
    return (
      <>
        <ModalDeNomeDeExibicao
          open={!list.nomeDeExibicao}
          onConfirm={list.definirNomeDeExibicao}
        />
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="animate-pulse text-muted-foreground">Carregando...</div>
        </div>
        <ModalDeSessaoEncerrada proximaSala={list.salas[0] ?? null} />
      </>
    );
  }

  if (!list.idDaSala) {
    const acaoDeRecuperacao = (recuperacao.recuperando || (user?.isAnonymous && list.salas.length === 0)) && (
      <div className="space-y-2 border-t border-border pt-3">
        <button type="button" disabled={recuperacao.recuperando}
          className="w-full rounded-lg border border-input px-3 py-2 text-sm font-medium disabled:opacity-60"
          onClick={() => void recuperacao.recuperar()}>
          {recuperacao.recuperando ? "Recuperando perfil…" : "Recuperar perfil com Google"}
        </button>
        <ReceberPerfilDeOutroAparelho recuperando={recuperacao.recuperando} aoConcluir={recuperacao.concluirPorCodigo} />
        {recuperacao.mensagem && <p role="status" className="text-sm">{recuperacao.mensagem}</p>}
      </div>
    );
    return (
      <>
        <ModalDeNomeDeExibicao
          open={!list.nomeDeExibicao}
          onConfirm={list.definirNomeDeExibicao}
          recuperacao={!list.nomeDeExibicao ? acaoDeRecuperacao : undefined}
          recuperando={recuperacao.recuperando}
        />
        <TelaDeIniciacao
          onCreate={handleCreateRoom}
          onJoin={handleJoinRoom}
          isCreating={isCreating}
          isJoining={isJoining || recuperacao.recuperando}
          canCreate={Boolean(list.nomeDeExibicao) && !recuperacao.recuperando}
          salas={list.salas}
          onSelecionarSala={list.trocarDeSala}
          recuperacao={list.nomeDeExibicao ? acaoDeRecuperacao : undefined}
        />
        <ModalDeSessaoEncerrada proximaSala={list.salas[0] ?? null} />
      </>
    );
  }

  return (
    <div className={styles.app}>
      <ModalDeNomeDeExibicao
        open={!list.nomeDeExibicao}
        onConfirm={list.definirNomeDeExibicao}
      />

      <BarraLateral
        open={state.sidebar.open}
        onOpenChange={state.sidebar.setOpen}
        current={state.views.current}
        onNavigate={state.views.set}
        onExportPDF={handlers.handleExportPDF}
        listId={list.idDaSala ?? undefined}
        onCopyCode={handlers.handleCopyCode}
        onDeleteList={() => list.estaCarregando || list.erroDeSincronizacao ? list.fecharSala() : setDeleteDialogOpen(true)}
        onLeaveList={() => list.estaCarregando || list.erroDeSincronizacao ? list.fecharSala() : setLeaveDialogOpen(true)}
        ehDono={list.ehDono}
        ownerName={list.nomeDoDonoDaSala}
        onResetItems={() => state.modals.reset.setOpen(true)}
        onClearAllItems={() => setClearAllItemsOpen(true)}
        onMarkAllBought={() => list.marcarTudoComoComprado()}
        salas={list.salas}
        onTrocarDeSala={handleSwitchRoom}
        onRenomearSala={list.renomearSala}
        onAbrirDialogoNovaSala={handleAbrirDialogoNovaSala}
      />

      {list.erroDeSincronizacao && (
        <div role="alert" className={styles.avisoDeSincronizacao}>
          <p>{list.erroDeSincronizacao}</p>
          <div className={styles.acoesDeSincronizacao}>
            <button type="button" onClick={list.tentarNovamenteSincronizacao}>Tentar novamente</button>
            <button type="button" onClick={list.fecharSala}>Voltar às minhas listas</button>
          </div>
        </div>
      )}

      <DialogoCriarOuEntrarNaSala
        aberto={dialogoNovaSalaAberto}
        onOpenChange={setDialogoNovaSalaAberto}
        onConfirmar={handleCreateRoomWithLabel}
        onEntrar={handleEnterRoom}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lista permanentemente?</AlertDialogTitle>
            <AlertDialogDescription>
              Você é o proprietário desta lista. Ao sair, todos os dados compartilhados serão removidos para todos os participantes, incluindo itens, histórico mensal e relatórios financeiros. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={list.estaApagando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={list.estaApagando}
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {list.estaApagando ? "Excluindo..." : "Excluir para todos"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(comprasPreservadas.leitura)} onOpenChange={(aberto) => {
        if (!aberto) comprasPreservadas.cancelarLeitura();
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Processar nota fiscal</AlertDialogTitle>
            <AlertDialogDescription>
              A nota ficará em Finalizar mês para você escolher o período. Sua lista atual continuará disponível.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={guardarCopia}
              disabled={comprasPreservadas.ocupado || list.estaCarregando || !list.itens.length}
              onChange={(evento) => definirGuardarCopia(evento.target.checked)}
            />
            <span>Salvar uma cópia da lista atual para reutilizar depois neste navegador</span>
          </label>
          {guardarCopia && (
            <p className="text-sm text-muted-foreground">
              Ao registrar a nota, a lista também ficará disponível no resumo do mês para os participantes da sala, caso o mês ainda não tenha uma lista salva.
            </p>
          )}
          {guardarCopia && comprasPreservadas.compras.copia && (
            <p className="text-sm text-muted-foreground">A nova cópia substitui a que está salva.</p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={comprasPreservadas.ocupado}>Cancelar</AlertDialogCancel>
            <button
              type="button"
              className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
              disabled={comprasPreservadas.ocupado || list.estaCarregando}
              onClick={async () => {
                if (await comprasPreservadas.processarLeitura(guardarCopia)) {
                  definirIdDaSalaComNotaRegistrada(list.idDaSala);
                  definirVista('finalize');
                }
              }}
            >
              {comprasPreservadas.ocupado ? 'Consultando NFC-e…' : 'Processar nota'}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={leaveDialogOpen} onOpenChange={(aberto) => {
        if (!estaSaindo) setLeaveDialogOpen(aberto);
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair da lista?</AlertDialogTitle>
            <AlertDialogDescription>
              Seu acesso à lista será removido. Os itens continuarão disponíveis para os outros participantes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={estaSaindo}>Cancelar</AlertDialogCancel>
            <button
              type="button"
              className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
              disabled={estaSaindo}
              onClick={() => void handleConfirmLeave()}
            >
              {estaSaindo ? "Saindo…" : "Sair da lista"}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {state.views.isList && (
        <AplicacaoDeComprasLista
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onAddCategory={() => state.modals.newCategory.setOpen(true)}
          onAdd={handlers.handleAdd}
          onRequestReset={() => state.modals.reset.setOpen(true)}
          onRequestClearAll={() => setClearAllItemsOpen(true)}
          onRequestRemove={(item) => state.modals.removerItem.setItem(item)}
          itemHandlers={handlers.itemHandlers}
          onAddItem={handleBulkImportItem}
          onMultiDetect={handleMultiDetect}
          onFinalizeClick={() => state.views.set('finalize')}
          onReportClick={() => state.views.set('report')}
          onHistoryClick={() => state.views.set('year')}
          onExportPDF={handlers.handleExportPDF}
          onOpenScanner={handleOpenScanner}
          aguardandoLeituraDaNota={aguardandoLeituraDaNota}
          hasRecurring={false}
          recurringCount={0}
          onShowRecurring={() => {}}
          estimativa={estimativaDaLista}
          onAplicarEstimativas={handleAplicarEstimativas}
        />
      )}

      {state.views.isReport && (
        <AplicacaoDeComprasRelatorio list={list} onMenuClick={() => state.sidebar.setOpen(true)} onCartClick={() => state.views.set('list')} />
      )}

      {state.views.isFinalize && (
        <AplicacaoDeComprasFinalizacao
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onFinalizeMonth={(monthKey) => handlers.handleFinalizeMonth(
            (record) => state.modals.overwriteMonth.setRecord(record),
            (data) => state.modals.clearAfterFinalize.setData(data),
            monthKey,
          )}
          onRemoveRecord={list.ehDono ? handlers.handleRemoveHistoryRecord : undefined}
          apelidos={comprasPreservadas.apelidos}
          ocupado={comprasPreservadas.ocupado}
          aoAlterarCorrespondencia={comprasPreservadas.alterarCorrespondencia}
          aoEsquecerApelido={comprasPreservadas.esquecerApelido}
        >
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
            aoLerOutraNota={handleOpenScanner}
          />
        </AplicacaoDeComprasFinalizacao>
      )}

      {state.views.isYear && (
        <AplicacaoDeComprasAno
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          yearSelected={state.filters.yearSelected}
          onYearChange={state.filters.setYearSelected}
        />
      )}

      {state.views.estaEmParticipantes && (
        <TelaDeParticipantes
          key={JSON.stringify([list.idDaSala, list.idDoDono])}
          idDaSala={list.idDaSala}
          idDaPessoaAtual={list.idDoDono}
          idDoDonoDaSala={list.idDoDonoDaSala}
          estaOnline={list.estaOnline}
          apelidoInicial={list.nomeDeExibicao ?? ''}
          aoAbrirMenu={() => state.sidebar.setOpen(true)}
          aoVoltarParaLista={() => state.views.set('list')}
        />
      )}

      {state.views.isSettings && (
        <AplicacaoDeComprasConfiguracoes
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onResetCustomCategories={handlers.handleResetCustomCategories}
          onExportPDF={handlers.handleExportPDF}
          onRemoveCategory={handlers.handleRemoveCategory}
        />
      )}

      <AplicacaoDeComprasModais
        resetOpen={state.modals.reset.open}
        onResetClose={() => state.modals.reset.setOpen(false)}
        onResetConfirm={() => { handlers.handleConfirmReset(); state.modals.reset.setOpen(false); }}
        newCatOpen={state.modals.newCategory.open}
        newCatName={state.modals.newCategory.name}
        onNewCatClose={() => state.modals.newCategory.setOpen(false)}
        onNewCatNameChange={state.modals.newCategory.setName}
        onNewCatConfirm={() => {
          if (handlers.handleCreateCategory(state.modals.newCategory.name)) {
            state.modals.newCategory.setOpen(false);
            state.modals.newCategory.setName('');
          }
        }}
        removeItemOpen={state.modals.removerItem.open}
        removerItem={state.modals.removerItem.item}
        onRemoveItemClose={() => state.modals.removerItem.setItem(null)}
        onRemoveItemConfirm={() => { handlers.handleConfirmRemove(state.modals.removerItem.item); state.modals.removerItem.setItem(null); }}
        mesAlterado={list.mesAlterado}
        onMonthChangeClose={(clear) => list.confirmarAlteracaoDoMes(clear)}
        overwriteOpen={state.modals.overwriteMonth.open}
        overwriteRecord={state.modals.overwriteMonth.record}
        onOverwriteClose={() => state.modals.overwriteMonth.setRecord(null)}
        onOverwriteConfirm={async () => {
          const registro = state.modals.overwriteMonth.record;
          if (!registro) return;
          const resultado = await handlers.handleConfirmOverwrite(registro.id);
          if (resultado.kind === 'saved' || resultado.kind === 'overwritten') {
            state.modals.overwriteMonth.setRecord(null);
            state.modals.clearAfterFinalize.setData({ monthName: resultado.record.monthName });
            showToast(`${resultado.record.monthName} registrado no histórico`, 'sucesso');
          } else if (resultado.kind === 'error') {
            showToast(resultado.error, 'erro');
          } else if (resultado.kind === 'pending_items') {
            showToast('Resolva os itens pendentes antes de salvar o mês.', 'aviso');
          }
        }}
        clearAfterFinalizeOpen={state.modals.clearAfterFinalize.open}
        clearAfterFinalizeMonth={state.modals.clearAfterFinalize.data?.monthName ?? null}
        onClearAfterFinalizeClose={() => state.modals.clearAfterFinalize.setData(null)}
        onClearAfterFinalizeConfirm={async () => { await handlers.handleConfirmClearAfterFinalize(); state.modals.clearAfterFinalize.setData(null); }}
        clearAllItemsOpen={clearAllItemsOpen}
        onClearAllItemsClose={() => setClearAllItemsOpen(false)}
        onClearAllItemsConfirm={handleConfirmClearAll}
      />
      <ModalDeSessaoEncerrada proximaSala={list.salas[0] ?? null} />
      <ModalDePreviaEmLote
        open={batchSegments !== null}
        onOpenChange={(open) => { if (!open) handleBatchCancel(); }}
        items={batchSegments ?? SEGMENTOS_EM_LOTE_VAZIOS}
        onConfirm={handleBatchConfirm}
        onCancel={handleBatchCancel}
      />
      <LazyModalBoundary name="ScannerDeNfce">
        <Suspense fallback={null}>
          <ScannerDeNfce
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            onScan={handleQRScan}
            idDaSala={list.idDaSala}
          />
        </Suspense>
      </LazyModalBoundary>
    </div>
  );
}
