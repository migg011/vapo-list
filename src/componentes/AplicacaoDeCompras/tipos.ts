import type { Item, Categoria, EstatisticasDaLista, ResultadoDaAdicao, RelatorioDeCategoria, RegistroDoHistorico, ResumoDoAno } from '@/tipos';
import type { PreferenciasDoUsuario } from '@/servicos/categorizacao/tipos';
import type { SalaDoIndice } from '@/servicos/salas/indiceDeSalas';

/** Fonte única: `src/tipos.ts` define; aqui só se reexporta. */
export type { SituacaoDeItemNoLote } from '@/tipos';

export interface ResultadoDaListaDeCompras {
  idDaSala: string | null;
  estaInicializando: boolean;
  idDoDono: string | null;
  criarSala: (rotulo?: string) => Promise<string>;
  entrarNaSala: (code: string) => Promise<string>;
  sairDaSala: () => void;
  fecharSala: () => void;
  erroDeSincronizacao: string | null;
  tentarNovamenteSincronizacao: () => void;
  desvincularDaSala: () => Promise<void>;
  trocarDeSala: (idDaSala: string) => void;
  salas: SalaDoIndice[];
  salasDoDono: SalaDoIndice[];
  renomearSala: (idDaSala: string, rotulo: string) => void;
  esquecerSala: (idDaSala: string) => void;
  apagarSala: () => Promise<boolean>;
  gerarLinkDeConvite: (listId: string) => string;

  nomeDeExibicao: string | null;
  definirNomeDeExibicao: (name: string) => void;
  ehDono: boolean;
  estaApagando: boolean;
  nomeDoDonoDaSala: string | null;
  idDoDonoDaSala: string | null;

  itens: Item[];
  categorias: Categoria[];
  categoriasCustomizadas: Record<string, string>;
  preferenciasDeCategorizacao: PreferenciasDoUsuario | null;
  estatisticas: EstatisticasDaLista;
  itensPorCategoria: Array<{ category: Categoria; items: Item[] }>;
  relatoriosPorCategoria: RelatorioDeCategoria[];
  historico: RegistroDoHistorico[];
  obterResumoDoAno: (year?: number) => ResumoDoAno;
  finalizarMesAtual: (options?: { force?: boolean; monthKey?: string }) => Promise<
    | { kind: 'future' }
    | { kind: 'empty' }
    | { kind: 'pending_items'; pendingCount: number }
    | { kind: 'exists'; record: RegistroDoHistorico }
    | { kind: 'saved'; record: RegistroDoHistorico }
    | { kind: 'overwritten'; record: RegistroDoHistorico }
    | { kind: 'error'; error: string }
  >;
  estaFinalizando: boolean;
  removerRegistroDoHistorico: (id: string) => void;
  limparHistorico: () => void;
  mesAlterado: boolean;
  idDestacado: string | null;
  confirmarAlteracaoDoMes: (clear: boolean) => void;

  adicionarItem: (name: string, fallbackCategoryId: string, qty?: number) => Promise<ResultadoDaAdicao>;
  removerItem: (id: string) => Promise<void>;
  atualizarQuantidade: (id: string, delta: number) => void;
  atualizarPreco: (id: string, price: number | undefined) => void;
  atualizarNomeDoItem: (id: string, newName: string) => void;
  alternarComprado: (id: string) => void;
  alternarIgnorado: (id: string) => void;
  redefinirTudo: () => Promise<void>;
  limparTudo: () => Promise<void>;
  marcarTudoComoComprado: () => Promise<void>;
  alternarCompradoDaCategoria: (categoryId: string) => Promise<void>;

  redefinirCategoriasCustomizadas: () => void;
  redefinirPreferencias: () => void;
  adicionarCategoria: (name: string) => string | null;
  removerCategoria: (id: string) => void;
  definirCategoriaDoItem: (itemId: string, categoryId: string) => void;

  estaCarregando: boolean;
  estaOnline: boolean;
}

export interface ManipuladoresDoItem {
  onToggleBought: (id: string) => void;
  onToggleSkip: (id: string) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onRequestRemove: (item: Item) => void;
  onChangeCategory: (itemId: string, categoryId: string) => void;
  onUpdatePrice: (id: string, price: number | undefined) => void;
  onUpdateName: (id: string, newName: string) => void;
  onAlternarCompradoDaCategoria: (categoryId: string) => Promise<void>;
}

export type { Item, Categoria, EstatisticasDaLista, ResultadoDaAdicao, RelatorioDeCategoria, RegistroDoHistorico, ResumoDoAno, SalaDoIndice };
