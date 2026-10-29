import type { Item, Categoria, EstatisticasDaLista, ResultadoDaAdicao, RelatorioDeCategoria, RegistroDoHistorico, ResumoDoAno } from '@/tipos';
import type { PreferenciasDoUsuario } from '@/servicos/categorizacao/tipos';

/** Fonte única: `resumoDoLote.ts` define; aqui só se reexporta. */
export type { SituacaoDeItemNoLote } from './resumoDoLote';

export interface ResultadoDaListaDeCompras {
  idDaSala: string | null;
  estaInicializando: boolean;
  idDoDono: string | null;
  criarSala: () => Promise<string>;
  entrarNaSala: (code: string) => Promise<string>;
  sairDaSala: () => void;
  apagarSala: () => Promise<boolean>;
  gerarLinkDeConvite: (listId: string) => string;

  nomeDeExibicao: string | null;
  definirNomeDeExibicao: (name: string) => void;
  ehDono: boolean;
  estaApagando: boolean;
  nomeDoDonoDaSala: string | null;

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
}

export type { Item, Categoria, EstatisticasDaLista, ResultadoDaAdicao, RelatorioDeCategoria, RegistroDoHistorico, ResumoDoAno };
