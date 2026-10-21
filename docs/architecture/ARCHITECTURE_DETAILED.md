# ANÁLISE ARQUITETURAL COMPLETA - VapoList

> **DOCUMENTO LEGADO — não confie no conteúdo.**
>
> Este documento descreve a arquitetura **antes** da reforma do código em
> português (fases 0 a 15 do `AGENTS.md`): os caminhos das pastas, os nomes
> dos módulos e o runtime do Gemini já não existem.
>
> A referência vigente é [`docs/architecture/OPERATIONAL_ARCHITECTURE.md`](../architecture/OPERATIONAL_ARCHITECTURE.md).
> O mapa de nomenclatura é [`docs/GLOSSARIO.md`](../GLOSSARIO.md).
>
> **Use este arquivo só como registro histórico.**

## ÍNDICE

1. Estrutura de Componentes
2. Hooks de Dados (Camada de Lógica)
3. Estrutura Firestore
4. Fluxo de Dados
5. Análise do Fluxo "Limpar Lista"
6. Gerenciamento de Estado de Navegação
7. Mapa Visual Detalhado

---

# 1. ESTRUTURA DE COMPONENTES

## 1.1 Arquitetura Geral de Componentes

```
src/components/
├── ShoppingApp/                          [ORQUESTRADOR PRINCIPAL]
│   ├── ShoppingApp.tsx                   (249 linhas) - Componente raiz
│   ├── ShoppingAppListView.tsx           (99 linhas)  - Renderização da lista
│   ├── ShoppingAppReportView.tsx         - Relatório financeiro
│   ├── ShoppingAppModals.tsx             (310+ linhas) - Todos os modais centralizados
│   ├── ShoppingAppViews.tsx              (161+ linhas) - Todas as views (History, Year, Finalize, Settings)
│   ├── useShoppingAppState.ts            (67 linhas)  - Estado de UI
│   ├── useShoppingAppHandlers.ts         (219 linhas) - Handlers de negócio
│   └── types.ts                          (83 linhas)  - Types específicos do ShoppingApp
│
├── AppSidebar/
│   └── AppSidebar.tsx                    (132 linhas) - Navegação lateral (Sheet)
│       └── Contém NAV_ITEMS com 6 views:
│           - list (Lista Atual)
│           - report (Relatório Financeiro)
│           - finalize (Finalizar Mês)
│           - history (Histórico Mensal)
│           - year (Resumo Anual)
│           - settings (Configurações)
│
├── Header/
│   ├── Header.tsx                        - Header da lista (com stats)
│   └── SecondaryHeader.tsx               - Header com "voltar" (para views)
│
├── HistoryView/
│   └── HistoryView.tsx                   (83 linhas) - Timeline visual do histórico
│
├── FinalizeMonthView/
│   └── FinalizeMonthView.tsx             (95 linhas) - Interface de finalização de mês
│
├── YearSummary/
│   └── YearSummary.tsx                   - Resumo anual agregado
│
├── SettingsPanel/
│   └── SettingsPanel.tsx                 (202+ linhas) - Painel de configurações
│       - Tema
│       - Lista Base (template)
│       - Exportação PDF
│       - Categorias customizadas
│
├── AddForm/
│   └── AddForm.tsx                       - Formulário de adição de items
│
├── CategorySection/
│   └── CategorySection.tsx               - Renderização de items por categoria
│
├── ItemRow/
│   └── ItemRow.tsx                       - Item individual (com ações)
│
├── BottomBar/
│   └── BottomBar.tsx                     (15 linhas) - Botão "Zerar Lista Manualmente"
│
├── RoomManager/
│   └── RoomManager.tsx                   - Gerenciamento de salas (criar/entrar)
│
├── Modal/
│   └── Modal.tsx                         - Componente genérico de modal
│
└── ui/                                   - Componentes Shadcn/ui (buttons, dialogs, etc.)
```

---

# 2. HOOKS DE DADOS (ARQUITETURA EM CAMADAS)

## 2.1 Orquestrador Principal

### `useShoppingList()` (203 linhas)

**Responsabilidade:** Compor todos os hooks especializados em uma API única.

**Composição:**

```
useShoppingList
├── useFeedback()                    - Toasts e feedback visual
├── useRoomManagement()              - Criar/entrar/sair de salas + migração
├── ()                - Sincronização realtime com Firestore
├── useItemOperations()              - CRUD de items
├── useCategoryManagement()          - CRUD de categorias
├── useBaseListManagement()          - CRUD de templates (lista base)
├── useHistoryManagement()           - CRUD de histórico
├── useShoppingListStats()           - Cálculos memoizados
└── [Estado local]                   - localCustomCategories
```

**Retorna 66 propriedades/métodos:**

- Estado da sala: `sharedListId`, `isInitializing`, `isMigrating`
- Dados: `items`, `categories`, `baseList`, `stats`, `history`
- Operações: `addItem`, `removeItem`, `updateQty`, etc.
- Room ops: `createRoom`, `joinRoom`, `leaveRoom`

---

## 2.2 Hook de Gerenciamento de Salas

### `useRoomManagement()` - Camada Core

**Arquivo:** `/src/hooks/core/useRoomManagement.ts` (419 linhas)

**Responsabilidades:**

1. Gerar ID de sala aleatório (XXXX-XXXX format)
2. Criar nova sala no Firestore
3. Entrar em sala existente
4. Sair da sala
5. Migrar dados locais para nuvem com atomicidade

**Key Features:**

```typescript
interface UseRoomManagementResult {
  sharedListId: string | null;
  isInitializing: boolean;
  isMigrating: boolean;
  ownerId: string | null;
  migrationData: {
    items: Item[];
    baseList: BaseItem[];
    hasData: boolean;
  } | null;
  createRoom: () => Promise<string>;
  joinRoom: (listId: string) => Promise<string>;
  leaveRoom: () => void;
  migrateLocalData: () => Promise<void>;
  skipMigration: () => void;
}
```

**Persistência:** Salva `sharedListId` em localStorage (chave "LIST_ID")

**Migração:** Usa `writeBatch()` para garantir atomicidade

```
Migration Flow:
├── Ler dados do localStorage
├── Validar com firestorePayloadValidator
├── Preparar batch de operações
├── setDoc em salas/{listId}
├── setDoc para cada item em salas/{listId}/items/{itemId}
├── setDoc para cada baseItem em salas/{listId}/listaBase/{idx}
├── setDoc para cada histórico em salas/{listId}/historico/{monthKey}
├── batch.commit()
└── Limpar localStorage
```

---

## 2.3 Hook de Sincronização Firebase

### `useFirebaseSync()` - Camada Core

**Arquivo:** `/src/hooks/core/useFirebaseSync.ts` (226 linhas)

**Responsabilidades:**

1. Ativar `onSnapshot()` listeners para 4 coleções
2. Normalizar dados recebidos
3. Gerenciar flags de loading granulares
4. NÃO fazer mutações (read-only)

**Listeners ativados:**

```
Sala doc: salas/{sharedListId}
├── Lê: categories, customCategories, updatedAt
│
Items collection: salas/{sharedListId}/items
├── Lê: id, name, categoryId, qty, status, price, createdAt
├── Normaliza: status validado contra ITEM_STATUS enum
│
Base List collection: salas/{sharedListId}/listaBase
├── Lê: name, categoryId, qty
│
History collection: salas/{sharedListId}/historico
├── Lê: id (format: YYYY-MM), monthName, totalSpent, totalProjected, categoryTotals
```

**Loading Flags:**

```typescript
itemsLoaded: boolean;
categoriesLoaded: boolean;
baseListLoaded: boolean;
historyLoaded: boolean;
isLoading: boolean; // Composite flag
```

---

## 2.4 Hooks de Operações com Items

### `useItemOperations()` - Camada Items

**Arquivo:** `/src/hooks/items/useItemOperations.ts` (352 linhas)

**Responsabilidades:**

1. Adicionar item (com deduplicação e auto-detecção de categoria)
2. Remover item
3. Atualizar quantidade (delta)
4. Atualizar preço
5. Marcar como "bought" (BOUGHT status)
6. Marcar como "skip" (SKIP status)
7. **RESETAR TODOS** (volta ao PENDING - mantém items)
8. **LIMPAR TODOS** (deleta tudo)

**Key Operations:**

#### ADD ITEM (com deduplicação):

```typescript
// Normalizar nome: lowercase, remove acentos, trim
// Verificar duplicata (caso-insensitivo)
if (existing) {
  updateDoc(itemRef, { qty: qty + 1, status: PENDING });
  return { kind: "merged", item, categoryId };
}
// Caso novo:
// 1. Auto-detectar categoria (guessCategory)
// 2. Ou usar preferência do usuário (customCategories)
// Criar item no Firestore
```

#### RESET ALL:

```typescript
// Itera sobre todos os items
// updateDoc para cada um com status: PENDING
// Usa batch para atomicidade
// Items continuam existindo, apenas muda status
```

#### CLEAR ALL:

```typescript
// Itera sobre todos os items
// delete para cada um (remove documento)
// Usa batch para atomicidade
// Items são removidos completamente
```

**Validação:**

```
createItemPayload() - Valida structure
updateItemPayload() - Valida updates
validateItemName() - Valida string (1-100 chars)
sanitizePrice() - Valida número
```

---

## 2.5 Hooks de Categorias

### `useCategoryManagement()` - Camada Items

**Arquivo:** `/src/hooks/items/useCategoryManagement.ts`

**Responsabilidades:**

1. Adicionar categoria customizada
2. Remover categoria (move items para "outros")
3. Mover item para categoria diferente
4. Resetar preferências de aprendizado (customCategories)

**customCategories Structure:**

```typescript
{
  "leite": "laticinio",           // preferência do usuário
  "pao": "padaria",
  ...
}
```

---

## 2.6 Hooks de Histórico

### `useHistoryManagement()` - Camada Templates

**Arquivo:** `/src/hooks/templates/useHistoryManagement.ts` (287 linhas)

**Responsabilidades:**

1. Compilar snapshot do mês atual
2. Finalizar mês (salvar no histórico)
3. Remover registro de histórico
4. Limpar todo histórico
5. Gerar resumo anual
6. Detectar mudança de mês (virada de mês)

**Key Flows:**

#### FINALIZE MONTH:

```typescript
function finalizeMonth(monthKey, items, categories, history, listId, force) {
  // monthKey format: "2026-04"

  // Verificar se é mês futuro
  if (isFutureMonth(monthKey)) return { kind: "future" };

  // Compilar snapshot
  const snapshot = buildMonthSnapshot(monthKey, items, categories);
  // Acumula: totalSpent, totalProjected, categoryTotals, topCategory

  // Verificar se tem dados
  if (snapshot.itemsCount === 0) return { kind: "empty" };

  // Verificar se já existe
  if (existing && !force) return { kind: "exists", record: existing };

  // Salvar em Firestore
  setDoc(doc(db, "salas", listId, "historico", monthKey), snapshot);

  return force ? { kind: "overwritten" } : { kind: "saved" };
}
```

#### DETECT MONTH CHANGE:

```typescript
useEffect(() => {
  const current = getCurrentMonthKey(); // "2026-05"
  const saved = storage.get("MONTH"); // "2026-04"

  if (!saved) {
    storage.set("MONTH", current);
    return;
  }

  if (saved !== current) {
    setMonthChanged(true);
    // Modal vai aparecer pedindo para:
    // 1. Finalizar mês atual
    // 2. Resetar status dos items
  }
}, []);
```

#### YEAR SUMMARY:

```typescript
function getYearSummary(year: number) {
  // Filtra históricos que começam com "2026-"
  // Calcula:
  // - totalSpent agregado
  // - totalProjected agregado
  // - Top 3 categorias por spent
  // - Peak month (maior gasto)
  //
  // Retorna YearSummary agregado
}
```

---

## 2.7 Hook de Lista Base

### `useBaseListManagement()` - Camada Templates

**Arquivo:** `/src/hooks/templates/useBaseListManagement.ts`

**Responsabilidades:**

1. Salvar lista atual como template
2. Carregar template para lista atual
3. Limpar template

**Flow:**

```
SAVE:
├── Itera items
├── Cria BaseItem (name, categoryId, qty)
└── setDoc em salas/{listId}/listaBase/{idx}

LOAD:
├── Lê baseList
├── Para cada item que NÃO existe na lista atual:
│   └── addItem (cria novo)
├── Para cada item que JÁ existe:
│   └── updateQty (incrementa)
└── Retorna contador de items carregados

CLEAR:
├── Lê baseList
└── delete para cada doc em listaBase
```

---

## 2.8 Hook de Stats Calculado

### `useShoppingListStats()` - Computed

**Arquivo:** `/src/hooks/computed/useShoppingListStats.ts`

**Responsabilidades:**

1. Calcular stats memoizados (pending, bought, skip count, progress)
2. Agrupar items por categoria
3. Compilar relatório por categoria

**Outputs:**

```typescript
{
  stats: {
    pending: number;
    bought: number;
    skip: number;
    total: number;
    progress: number; // bought / (bought + pending) %
    spent: number; // price * qty apenas BOUGHT
    projected: number; // price * qty todos (exceto SKIP)
  }
  itemsByCategory: Array<{ category; items }>;
  categoryReports: Array<{ categoryId; itemCount; spent; projected }>;
}
```

---

## 2.9 Hook de Feedback (Toasts)

### `useFeedback()` - Utilidades

**Arquivo:** `/src/hooks/useFeedback.ts`

**Responsabilidades:**

1. Mostrar toasts (success, error, warning, info, loading)
2. Detectar status online/offline
3. Detectar status de sincronização

**Retorna:**

```typescript
{
  (showSuccess, showError, showWarning, showInfo, showLoading);
  isOnline: boolean;
  isSyncing: boolean;
}
```

---

# 3. ESTRUTURA FIRESTORE

## 3.1 Schema Completo

```
Firestore
└── salas/{salaId}
    ├── [Document Fields]
    │   ├── ownerId: string (quem criou a sala)
    │   ├── createdAt: timestamp
    │   ├── updatedAt: timestamp
    │   ├── categories: Category[]
    │   │   └── [ { id, name, color } ]
    │   └── customCategories: Record<string, string>
    │       └── { "leite": "laticinio", ... }
    │
    ├── items/{itemId}
    │   ├── id: string (UUID)
    │   ├── name: string
    │   ├── categoryId: string
    │   ├── qty: number (inteiro positivo)
    │   ├── status: 'pending' | 'bought' | 'skip'
    │   ├── price?: number (opcional, BRL)
    │   ├── createdAt: timestamp
    │   └── ownerId?: string (quem criou, para future audit)
    │
    ├── listaBase/{docId}
    │   ├── name: string
    │   ├── categoryId: string
    │   └── qty: number
    │
    ├── historico/{monthKey}
    │   ├── id: string (format: "2026-04")
    │   ├── monthName: string ("abril de 2026")
    │   ├── finalizedAt: timestamp
    │   ├── totalSpent: number
    │   ├── totalProjected: number
    │   ├── itemsCount: number
    │   ├── categoryTotals: Record<categoryId, {
    │   │   ├── name: string
    │   │   ├── color: string
    │   │   ├── spent: number
    │   │   └── projected: number
    │   │ }>
    │   ├── topCategoryId?: string
    │   └── topCategoryName?: string
    │
    └── [Outros docs/subcoleções não neste escopo]
```

## 3.2 Firestore Security Rules

```
salas/{salaId}
├── GET: autenticado
├── CREATE: autenticado + createdAt validado
├── UPDATE: apenas categories, customCategories, updatedAt
├── DELETE: bloqueado
│
items/{itemId}
├── READ: autenticado
├── CREATE/UPDATE: autenticado + validação de campos
├── DELETE: autenticado
│
listaBase/{docId}
├── READ/WRITE: autenticado
│
historico/{recordId}
├── READ: autenticado
├── CREATE: autenticado + recordId matches YYYY-MM
├── UPDATE/DELETE: bloqueado
```

---

# 4. FLUXO DE DADOS COMPLETO

## 4.1 Inicialização

```
App.tsx
└── App Component
    └── useEffect: initializeFirebaseApp()
        │
        ├── Firebase Config validado
        │
        └── AuthLoader
            └── useAuth()
                │
                └── Index Page (Router)
                    │
                    └── ShoppingApp
                        │
                        ├── useShoppingAppState()
                        │   └── Estado de UI (views, modals, sidebar)
                        │
                        ├── useShoppingList()
                        │   │
                        │   ├── useFeedback()
                        │   │
                        │   ├── useRoomManagement()
                        │   │   └── Lê sharedListId do localStorage
                        │   │
                        │   ├── useFirebaseSync(sharedListId)
                        │   │   └── onSnapshot listeners para:
                        │   │       ├── salas/{sharedListId}
                        │   │       ├── salas/{sharedListId}/items
                        │   │       ├── salas/{sharedListId}/listaBase
                        │   │       └── salas/{sharedListId}/historico
                        │   │
                        │   ├── useItemOperations()
                        │   ├── useCategoryManagement()
                        │   ├── useBaseListManagement()
                        │   ├── useHistoryManagement()
                        │   └── useShoppingListStats()
                        │
                        ├── useShoppingAppHandlers()
                        │
                        └── Render Views
                            ├── AppSidebar (navegação)
                            ├── ShoppingAppListView (lista)
                            ├── ShoppingAppReportView (relatório)
                            ├── ShoppingAppFinalizeView (finalizar)
                            ├── ShoppingAppHistoryView (histórico)
                            ├── ShoppingAppYearView (resumo anual)
                            ├── ShoppingAppSettingsView (configurações)
                            └── ShoppingAppModals (todos os modals)
```

## 4.2 Fluxo de Dados Real-time

```
Firebase Firestore
│
└── onSnapshot listeners (em useFirebaseSync)
    │
    ├── items collection listener
    │   └── setItems(data)
    │
    ├── categories listener (sala doc)
    │   └── setCategories(data)
    │
    ├── customCategories listener
    │   └── setCustomCategories(data)
    │
    ├── baseList collection listener
    │   └── setBaseList(data)
    │
    └── historico collection listener
        └── setHistory(data)
            │
            ├── Normalizações aplicadas
            ├── Loading flags atualizadas
            │
            └── useShoppingList retorna dados atualizados
                │
                ├── useShoppingListStats (recalcula)
                │
                └── Componentes rerender com dados novos
                    ├── Stats em Header
                    ├── Items em CategorySection
                    ├── History em HistoryView
                    └── Relatório em FinancialReport
```

---

# 5. FLUXO ATUAL DE "LIMPAR LISTA"

## 5.1 Caminho Completo: Do Clique ao Firestore

### Step 1: UI Trigger (BottomBar)

```typescript
// src/components/BottomBar/BottomBar.tsx
<button onClick={onReset}>
  Zerar Lista Manualmente
</button>

// Callback: onReset vem de ShoppingAppListView
// Que chama: () => state.modals.reset.setOpen(true)
```

### Step 2: Modal Confirmação (ShoppingAppModals)

```typescript
// src/components/ShoppingApp/ShoppingAppModals.tsx
<Modal
  title="Zerar Lista"
  open={resetOpen}
  onConfirm={onResetConfirm}
  onCancel={onResetClose}
/>
```

### Step 3: Handler de Confirmação (useShoppingAppHandlers)

```typescript
// src/components/ShoppingApp/useShoppingAppHandlers.ts
const handleConfirmReset = () => {
  list.resetAll(); // ← Chama o hook
  showToast("Lista zerada");
};
```

### Step 4: resetAll Hook (useItemOperations)

```typescript
// src/hooks/items/useItemOperations.ts
const resetAll = useCallback(async () => {
  if (!ready) return;

  try {
    const batch = writeBatch(getDb());

    // Itera cada item
    items.forEach((it) => {
      batch.update(
        doc(getDb(), "salas", sharedListId!, "items", it.id),
        { status: ITEM_STATUS.PENDING }, // ← Apenas muda status
      );
    });

    await batch.commit(); // ← Operação atômica
    handleSuccess("Lista zerada");
  } catch (err) {
    handleError("Erro ao zerar lista", err);
  }
}, [items, sharedListId, ready]);
```

### Step 5: Firestore Atualização

```
writeBatch executa:
├── Atualiza salas/{salaId}/items/{itemId}
│   └── { status: 'pending' }
├── Atualiza salas/{salaId}/items/{itemId2}
│   └── { status: 'pending' }
├── [... mais items ...]
└── batch.commit() = Operação ATÔMICA
    ├── Tudo sucede ou nada
    └── Nenhum arquivo parcial
```

### Step 6: Real-time Sync (useFirebaseSync)

```
Firebase dispara onSnapshot no items collection
│
├── Normalizações aplicadas
├── setItems([...]) com status atualizado
│
└── useShoppingListStats recalcula
    ├── pending = todos os items
    ├── bought = 0
    ├── skip = 0
    ├── progress = 0
    └── spent = 0
```

### Step 7: Componentes Rerender

```
ShoppingApp rerenderiza
│
├── stats.pending = todos
├── stats.bought = 0
├── stats.progress = 0%
│
└── CategorySection renderiza items
    └── Cada item com status='pending'
        └── Checkbox desmarcado
        └── Badge removido
```

## 5.2 Diferença: resetAll vs clearAll

```
RESET ALL (zerada lista manualmente)
├── Items continuam no Firestore
├── Status muda para 'pending'
├── Quantidade permanece
├── Preço permanece
├── Total itens: MESMO
└── Resultado: Lista aparenta "nova"

CLEAR ALL (limpar após finalizar mês)
├── Items são DELETADOS do Firestore
├── Nenhum documento permanece
├── Quantidade 0
├── Preço 0
├── Total itens: 0
└── Resultado: Lista completamente vazia
```

## 5.3 Hooks Tocados por "Zerar Lista"

```
resetAll()
│
├── useItemOperations
│   └── updateDoc() via writeBatch
│       └── Firestore items collection
│
├── useFirebaseSync
│   └── onSnapshot listener dispara
│       └── setItems([...])
│
├── useShoppingListStats
│   └── Recalcula stats (bought → 0, pending → total)
│
└── Toast Feedback
    └── useFeedbackToast
        └── Mostra "Lista zerada"
```

---

# 6. ESTADO DE NAVEGAÇÃO

## 6.1 Gerenciamento de Views

### useShoppingAppState Hook

```typescript
// src/components/ShoppingApp/useShoppingAppState.ts

type SidebarView =
  | "list"
  | "report"
  | "finalize"
  | "history"
  | "year"
  | "settings";

export function useShoppingAppState() {
  const [view, setView] = useState<SidebarView>("list");

  return {
    views: {
      current: view,
      set: setView,
      isList: view === "list",
      isReport: view === "report",
      isFinalize: view === "finalize",
      isHistory: view === "history",
      isYear: view === "year",
      isSettings: view === "settings",
    },
  };
}
```

### AppSidebar Navigation

```typescript
// src/components/AppSidebar/AppSidebar.tsx

const NAV_ITEMS = [
  { id: 'list', label: 'Lista Atual', Icon: ShoppingCart },
  { id: 'report', label: 'Relatório Financeiro', Icon: FileBarChart2 },
  { id: 'finalize', label: 'Finalizar Mês', Icon: CheckCircle },
  { id: 'history', label: 'Histórico Mensal', Icon: History },
  { id: 'year', label: 'Resumo Anual', Icon: CalendarRange },
  { id: 'settings', label: 'Configurações', Icon: Settings },
];

// Clique em nav item:
onNavigate(viewId)  // ShoppingApp.tsx
  └── state.views.set(viewId)
      └── [view] muda
          └── Renderização condicional muda
```

### Views Renderizadas Condicionalmente

```typescript
// src/components/ShoppingApp/ShoppingApp.tsx

{state.views.isList && <ShoppingAppListView ... />}
{state.views.isReport && <ShoppingAppReportView ... />}
{state.views.isFinalize && <ShoppingAppFinalizeView ... />}
{state.views.isHistory && <ShoppingAppHistoryView ... />}
{state.views.isYear && <ShoppingAppYearView ... />}
{state.views.isSettings && <ShoppingAppSettingsView ... />}
```

## 6.2 Estado de Modals

```typescript
const modals = {
  reset: { open, setOpen },
  newCategory: { open, setOpen, name, setName },
  removeItem: { open, item, setItem },
  confirmLoadBase: { open, setOpen },
  overwriteMonth: { open, record, setRecord },
  clearAfterFinalize: { open, data, setData },
  migration: { open, setOpen },
};
```

---

# 7. MAPA VISUAL DETALHADO DA ARQUITETURA

## 7.1 Estrutura de Arquivos Críticos

```
src/
├── App.tsx                             [ENTRY POINT]
│   └── Providers: QueryClient, AuthProvider, ThemeProvider, Router
│
├── pages/
│   ├── Index.tsx                      [Main routing]
│   ├── JoinRoomPage.tsx               [Room join flow]
│   └── NotFound.tsx
│
├── components/
│   │
│   ├── ShoppingApp/                   [ORQUESTRADOR]
│   │   ├── ShoppingApp.tsx            (249 linhas) - Composição principal
│   │   ├── useShoppingAppState.ts     (67 linhas)  - Estado de UI
│   │   ├── useShoppingAppHandlers.ts  (219 linhas) - Handlers de negócio
│   │   ├── ShoppingAppListView.tsx    (99 linhas)  - View: Lista
│   │   ├── ShoppingAppReportView.tsx  - View: Relatório
│   │   ├── ShoppingAppViews.tsx       (161+ linhas) - Views: History, Year, Finalize, Settings
│   │   ├── ShoppingAppModals.tsx      (310+ linhas) - Todos os modals
│   │   └── types.ts                   (83 linhas)  - Types
│   │
│   ├── AppSidebar/
│   │   └── AppSidebar.tsx             (132 linhas) - Navegação com Sheet
│   │
│   ├── Header/
│   │   ├── Header.tsx                 - Header da lista
│   │   └── SecondaryHeader.tsx        - Header alternativo
│   │
│   ├── HistoryView/
│   │   └── HistoryView.tsx            (83 linhas) - Timeline
│   │
│   ├── FinalizeMonthView/
│   │   └── FinalizeMonthView.tsx      (95 linhas) - Finalização
│   │
│   ├── YearSummary/
│   │   └── YearSummary.tsx            - Resumo anual
│   │
│   ├── SettingsPanel/
│   │   └── SettingsPanel.tsx          (202+ linhas) - Configurações
│   │
│   ├── AddForm/
│   │   └── AddForm.tsx                - Input de items
│   │
│   ├── CategorySection/
│   │   └── CategorySection.tsx        - Agrupamento por categoria
│   │
│   ├── ItemRow/
│   │   └── ItemRow.tsx                - Item individual
│   │
│   ├── BottomBar/
│   │   └── BottomBar.tsx              (15 linhas) - Botão reset
│   │
│   ├── RoomManager/
│   │   └── RoomManager.tsx            - Criar/entrar salas
│   │
│   ├── Modal/
│   │   └── Modal.tsx                  - Modal genérico
│   │
│   └── ui/                            - Shadcn components
│
├── hooks/                             [LÓGICA DE DADOS]
│   │
│   ├── core/
│   │   ├── useRoomManagement.ts       (419 linhas) - Salas + migração
│   │   └── useFirebaseSync.ts         (226 linhas) - Sync realtime
│   │
│   ├── items/
│   │   ├── useItemOperations.ts       (352 linhas) - CRUD items + reset/clear
│   │   └── useCategoryManagement.ts   - CRUD categorias
│   │
│   ├── templates/
│   │   ├── useBaseListManagement.ts   - CRUD lista base
│   │   └── useHistoryManagement.ts    (287 linhas) - CRUD histórico
│   │
│   ├── computed/
│   │   └── useShoppingListStats.ts    - Stats memoizados
│   │
│   ├── useShoppingList.ts             (203 linhas) - ORQUESTRADOR
│   ├── useFeedback.ts                 - Toasts + conexão
│   ├── useFeedbackToast.ts            - API simplificada
│   ├── useVoiceRecognition.ts         - Reconhecimento de voz
│   └── index.ts                       - Exports
│
├── lib/
│   ├── firebase.ts                    - Config + inicialização
│   ├── authProvider.tsx               - Auth context
│   ├── parseSimpleList.ts             - Parser de listas
│   └── utils.ts
│
├── utils/
│   ├── data/
│   │   ├── categoryDictionary.ts      - Dicionário de categorias
│   │   └── guessCategory.ts           - Detecção automática
│   │
│   ├── formatting/
│   │   ├── dateUtils.ts               - Formatação de datas
│   │   └── formatCurrency.ts          - Formatação BRL
│   │
│   ├── validation/
│   │   ├── firestorePayloadValidator.ts - Validação de payloads
│   │   └── validateItemName.ts        - Validação de nomes
│   │
│   ├── storage.ts                     - LocalStorage API
│   └── index.ts
│
├── constants/
│   └── categories.ts                  - DEFAULT_CATEGORIES, ITEM_STATUS
│
├── services/
│   └── ExportService.ts               - Exportação PDF
│
└── types.ts                           [TYPES GLOBAIS]
    ├── Item
    ├── Category
    ├── ShoppingStats
    ├── HistoryRecord
    ├── YearSummary
    └── ...
```

## 7.2 Fluxo de Dados - Diagrama ASCII

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         APLICAÇÃO VAPORLIST                                 │
└─────────────────────────────────────────────────────────────────────────────┘

                              [App.tsx]
                                  │
                    ┌─────────────┼─────────────┐
                    │             │             │
              [Router]     [AuthProvider]  [ThemeProvider]
                    │
            ┌───────┴────────┐
            │                │
        [Index]         [JoinRoom]
            │
        [ShoppingApp] ────────────────────────────────────────┐
            │                                                  │
    ┌───────┼───────────────────┐                             │
    │       │                   │                             │
    │   State Mgmt          Data Layer                         │
    │       │                   │                             │
    │   ┌───┴─────┐        ┌────┴─────────────────────┐      │
    │   │         │        │                         │      │
    │   │         │        │  useShoppingList()      │      │
    │   │         │        │     (Orquestrador)      │      │
    │   │         │        │         │               │      │
    │   │         │        │    ┌────┴─────────────┐ │      │
    │   │         │        │    │                 │ │      │
    │   │         │        │    ├─ useRoomMgmt    │ │      │
    │   │         │        │    ├─ useFirebaseSync│ │      │
    │   │         │        │    ├─ useItemOps    │ │      │
    │   │         │        │    ├─ useCategoryMgmt │ │      │
    │   │         │        │    ├─ useBaseListMgmt │ │      │
    │   │         │        │    ├─ useHistoryMgmt  │ │      │
    │   │         │        │    ├─ useShoppingListStats │  │
    │   │         │        │    └─────────────────┘ │      │
    │   │         │        │                         │      │
    │   │         │        └────┬────────────────────┘      │
    │   │         │             │                            │
    │   │         │             ▼                            │
    │   │         │        [Firestore]                       │
    │   │         │        ┌──────────────────────┐          │
    │   │         │        │ salas/{salaId}      │          │
    │   │         │        │ ├─ items/*          │          │
    │   │         │        │ ├─ historico/*      │          │
    │   │         │        │ └─ listaBase/*      │          │
    │   │         │        └──────────────────────┘          │
    │   │         │                                           │
    │   │    ┌────┴─────────────────────┐                    │
    │   │    │                          │                    │
    │   │  useShoppingAppState()   useShoppingAppHandlers()  │
    │   │      │                         │                   │
    │   │      ▼                         ▼                   │
    │   │   (modals)               (handlers)               │
    │   │   (views)                (operations)             │
    │   │   (sidebar)                                       │
    │   │                                                   │
    │   └──────────────┬──────────────────────────┘         │
    │                  │                                    │
    ├──────────────────┴──────────────────┐                │
    │                                     │                │
    └─────────────────────────────────────┼────────────────┘
                                          │
                    ┌─────────────────────┼─────────────────┐
                    │                     │                 │
            [AppSidebar]        [Component Tree]    [Modals]
            ├─ list              │                   │
            ├─ report            ├─ Header          ├─ Reset
            ├─ finalize          ├─ AddForm         ├─ NewCategory
            ├─ history           ├─ CategorySection ├─ RemoveItem
            ├─ year              ├─ ItemRow         ├─ ConfirmLoadBase
            └─ settings          ├─ BottomBar       ├─ Overwrite
                                 └─ EmptyState      ├─ ClearAfterFinalize
                                                    └─ Migration
```

## 7.3 Fluxo "Zerar Lista" - Sequência Detalhada

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    FLUXO COMPLETO: "ZERAR LISTA"                            │
└─────────────────────────────────────────────────────────────────────────────┘

[BottomBar]
   │
   ├─ Clique em "Zerar Lista Manualmente"
   │
   ▼
[ShoppingAppListView]
   │
   ├─ onRequestReset()
   │
   ▼
[useShoppingAppState]
   │
   ├─ state.modals.reset.setOpen(true)
   │
   ▼
[ShoppingAppModals]
   │
   ├─ Modal renderizado com confirmação
   │
   ▼
[Usuário Confirma]
   │
   └─ onResetConfirm()
      │
      ▼
[useShoppingAppHandlers]
   │
   ├─ handleConfirmReset()
   │   │
   │   ├─ list.resetAll()
   │   └─ showToast('Lista zerada')
   │
   ▼
[useItemOperations]
   │
   ├─ resetAll()
   │   │
   │   ├─ writeBatch(getDb())
   │   │   │
   │   │   ├─ items.forEach((it) => {
   │   │   │     batch.update(
   │   │   │       doc("salas", listId, "items", it.id),
   │   │   │       { status: 'pending' }
   │   │   │     )
   │   │   │   })
   │   │   │
   │   │   └─ batch.commit()
   │   │
   │   ▼
   │  [Firestore Database]
   │   │
   │   ├─ UPDATE salas/{salaId}/items/{itemId}
   │   │   └─ status: 'pending'
   │   │
   │   ├─ UPDATE salas/{salaId}/items/{itemId2}
   │   │   └─ status: 'pending'
   │   │
   │   └─ [... ATOMICAMENTE ...]
   │
   └─ handleSuccess("Lista zerada")

[Firestore Real-time Listener]
   │
   ├─ onSnapshot dispara no items collection
   │
   ▼
[useFirebaseSync]
   │
   ├─ setItems([...] com status='pending')
   │
   ▼
[useShoppingList]
   │
   ├─ items retornado com novo estado
   │
   ▼
[useShoppingListStats]
   │
   ├─ Recalcula:
   │  ├─ pending = todos
   │  ├─ bought = 0
   │  ├─ skip = 0
   │  └─ progress = 0%
   │
   ▼
[ShoppingApp Re-renderiza]
   │
   ├─ stats.progress = 0%
   ├─ items com status='pending'
   │
   ▼
[CategorySection]
   │
   ├─ Renderiza items
   │  └─ Checkboxes desmarcados
   │     Badges removidos
   │
   ▼
[Toast Feedback]
   │
   └─ Exibe: "Lista zerada"
```

## 7.4 Pontos de Integração com Firestore

```
┌─────────────────────────────────────────────────────────────────────┐
│              PONTOS DE INTEGRAÇÃO COM FIRESTORE                     │
└─────────────────────────────────────────────────────────────────────┘

1. CRIAR SALA
   └─ useRoomManagement.createRoom()
      ├─ Gera listId (XXXX-XXXX)
      └─ setDoc(doc("salas", listId), {
           ownerId, categories, customCategories, createdAt, updatedAt
         })

2. SINCRONIZAÇÃO REALTIME (READ)
   └─ useFirebaseSync()
      ├─ onSnapshot(collection("salas", listId, "items"), setItems)
      ├─ onSnapshot(doc("salas", listId), setCategoriesData)
      ├─ onSnapshot(collection("salas", listId, "historico"), setHistory)
      └─ onSnapshot(collection("salas", listId, "listaBase"), setBaseList)

3. ADICIONAR ITEM (WRITE)
   └─ useItemOperations.addItem()
      └─ setDoc(doc("salas", listId, "items", itemId), {
           id, name, categoryId, qty, status, price, createdAt
         })

4. ATUALIZAR ITEM (UPDATE)
   └─ updateDoc(doc("salas", listId, "items", itemId), {
        qty, status, price
      })

5. DELETAR ITEM (DELETE)
   └─ deleteDoc(doc("salas", listId, "items", itemId))

6. ZERAR LISTA (BATCH UPDATE)
   └─ writeBatch()
      └─ items.forEach(it => batch.update(..., { status: 'pending' }))

7. LIMPAR LISTA (BATCH DELETE)
   └─ writeBatch()
      └─ items.forEach(it => batch.delete(...))

8. FINALIZAR MÊS (WRITE)
   └─ setDoc(doc("salas", listId, "historico", monthKey), {
        id, monthName, totalSpent, totalProjected, categoryTotals, ...
      })

9. REMOVER HISTÓRICO (DELETE)
   └─ deleteDoc(doc("salas", listId, "historico", monthKey))

10. SALVAR LISTA BASE (WRITE)
    └─ items.forEach(it => {
         setDoc(doc("salas", listId, "listaBase", idx), {
           name, categoryId, qty
         })
       })

11. ATUALIZAR CATEGORIAS (UPDATE)
    └─ updateDoc(doc("salas", listId), {
         categories, customCategories, updatedAt
       })
```

---

# 8. RESUMO EXECUTIVO

## Arquitetura em Camadas

```
┌─────────────────────────────────────┐
│     PRESENTATION LAYER              │
│  (Componentes React)                │
│                                     │
│  ShoppingApp (orquestrador)         │
│  ├─ AppSidebar (navegação)          │
│  ├─ Header + AddForm                │
│  ├─ CategorySection + ItemRow       │
│  ├─ HistoryView                     │
│  ├─ FinalizeMonthView               │
│  ├─ YearSummary                     │
│  ├─ SettingsPanel                   │
│  └─ Modals                          │
└─────────────────────────────────────┘
            ▲
            │ Props & Callbacks
            │
┌─────────────────────────────────────┐
│     LOGIC LAYER                     │
│  (Hooks Customizados)               │
│                                     │
│  useShoppingList (orquestrador)     │
│  ├─ useRoomManagement               │
│  ├─ useFirebaseSync                 │
│  ├─ useItemOperations               │
│  ├─ useCategoryManagement           │
│  ├─ useBaseListManagement           │
│  ├─ useHistoryManagement            │
│  └─ useShoppingListStats            │
└─────────────────────────────────────┘
            ▲
            │ Read/Write Operations
            │
┌─────────────────────────────────────┐
│     DATA LAYER                      │
│  (Firebase Firestore)               │
│                                     │
│  salas/{salaId}                     │
│  ├─ items/*                         │
│  ├─ historico/*                     │
│  └─ listaBase/*                     │
└─────────────────────────────────────┘
```

## Estados Chave Gerenciados

```
1. ROOM STATE
   ├─ sharedListId (persistido em localStorage)
   └─ ownerId (quem criou a sala)

2. DATA STATE (sincronizado com Firestore)
   ├─ items[] (realtime)
   ├─ categories[] (realtime)
   ├─ customCategories{} (realtime)
   ├─ baseList[] (realtime)
   └─ history[] (realtime)

3. UI STATE (localStorage + useState)
   ├─ currentView ('list', 'report', ...)
   ├─ sidebarOpen (boolean)
   ├─ modalStates (reset, newCategory, etc)
   └─ filtros (yearSelected)

4. COMPUTED STATE (memoizado)
   ├─ stats (pending, bought, progress)
   ├─ itemsByCategory[]
   └─ categoryReports[]
```

## Fluxos Principais

```
1. INIT
   App → useShoppingList → useFirebaseSync → onSnapshot listeners ativados

2. ADD ITEM
   Input → addItem() → setDoc → onSnapshot → rerenderizar

3. UPDATE ITEM
   Ação → updateDoc() → onSnapshot → rerenderizar

4. DELETE ITEM
   Confirm → deleteDoc() → onSnapshot → rerenderizar

5. ZERAR LISTA
   Click → handleConfirmReset() → resetAll() → writeBatch(updateDoc) → onSnapshot → rerenderizar

6. FINALIZAR MÊS
   Click → finalizeMonth() → setDoc(historico) → onSnapshot → rerenderizar

7. NAVEGAR
   Click menu → state.views.set(viewId) → renderização condicional
```
