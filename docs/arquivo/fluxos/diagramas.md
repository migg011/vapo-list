# Diagramas de Fluxo - VapoList

> **DOCUMENTO LEGADO — não confie no conteúdo.**
>
> Este documento descreve a arquitetura **antes** da reforma do código em
> português (fases 0 a 15 do `AGENTS.md`): os caminhos das pastas, os nomes
> dos módulos e o runtime do Gemini já não existem.
>
> A referência vigente é [`docs/architecture/OPERATIONAL_ARCHITECTURE.md`](../../architecture/OPERATIONAL_ARCHITECTURE.md).
> O mapa de nomenclatura é [`docs/GLOSSARIO.md`](../../GLOSSARIO.md).
>
> **Use este arquivo só como registro histórico.**

## 1. Fluxo de Inicialização Completo

```
┌──────────────────────────────────────────────────────────────────┐
│ APLICAÇÃO INICIA                                                 │
└──────────────────────────────────────────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────────────┐
│ main.tsx → App.tsx                                               │
│ ├─ QueryClientProvider                                           │
│ ├─ AuthProvider (Firebase Auth)                                  │
│ ├─ ThemeProvider                                                 │
│ └─ BrowserRouter                                                 │
└──────────────────────────────────────────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────────────┐
│ useEffect: initializeFirebaseApp()                               │
│ ├─ validateFirebaseConfig()                                      │
│ └─ initializeApp() + initializeFirestore()                       │
└──────────────────────────────────────────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────────────┐
│ AuthLoader: useAuth() → verificar autenticação                   │
└──────────────────────────────────────────────────────────────────┘
                            ▼
                  ┌─────────┴─────────┐
                  ▼                   ▼
          [Autenticado]        [Não autenticado]
                  │                   │
                  ▼                   ▼
            [Index Page]      [Login/Auth]
                  │
                  ▼
         ┌─────────────────────────┐
         │ ShoppingApp Component   │
         └─────────────────────────┘
                  │
        ┌─────────┼─────────┐
        ▼         ▼         ▼
    [State]   [Data]   [Handlers]
        │       │         │
        │       ▼         │
        │   useShoppingList()
        │       │
    ┌───┴───────┼───────────────────┐
    │           │                   │
    ▼           ▼                   ▼
useShoppingAppState() | useShoppingAppHandlers()
    │
    ├─ useFeedback()
    ├─ useRoomManagement()
    │   └─ Lê localStorage: sharedListId
    │
    ├─ useFirebaseSync(sharedListId)
    │   └─ Se sharedListId existe:
    │       ├─ onSnapshot(salas/{id})
    │       ├─ onSnapshot(salas/{id}/items)
    │       ├─ onSnapshot(salas/{id}/listaBase)
    │       └─ onSnapshot(salas/{id}/historico)
    │
    ├─ useItemOperations()
    ├─ useCategoryManagement()
    ├─ useBaseListManagement()
    ├─ useHistoryManagement()
    └─ useShoppingListStats()
            │
            └─ [INITIALIZADO]
                ▼
        ┌──────────────────┐
        │ Renderiza Views  │
        │ ├─ AppSidebar    │
        │ ├─ Header        │
        │ ├─ List View     │
        │ └─ Modals        │
        └──────────────────┘
```

---

## 2. Fluxo "Zerar Lista" - Completo

```
USUÁRIO CLICA NO BOTÃO "ZERAR LISTA MANUALMENTE"
                │
                ▼
        ┌──────────────────┐
        │ BottomBar        │
        │ onClick={onReset}│
        └──────────────────┘
                │
        [onReset vem de ShoppingAppListView]
                │
                ▼
        ┌──────────────────────────────────────┐
        │ ShoppingAppListView                  │
        │ onRequestReset={() =>                │
        │   state.modals.reset.setOpen(true)   │
        │ }                                    │
        └──────────────────────────────────────┘
                │
                ▼
        ┌─────────────────────────────┐
        │ useShoppingAppState (hooks) │
        │ state.modals.reset.open = true
        └─────────────────────────────┘
                │
                ▼
        ┌────────────────────────────┐
        │ ShoppingAppModals renders  │
        │ <Modal                     │
        │   open={resetOpen}         │
        │   onConfirm={handleConfirm}│
        │   onCancel={handleCancel}  │
        │ />                         │
        └────────────────────────────┘
                │
        ┌───────┴────────┐
        ▼                ▼
    [CONFIRMA]      [CANCELA]
        │               │
        ▼               ▼
  handleConfirm    setOpen(false)
        │               │
        ▼               ▼
  [Modal Fecha]  ◄────┘
        │
        ▼
┌────────────────────────────────────────────┐
│ useShoppingAppHandlers.handleConfirmReset()│
│ ├─ list.resetAll()                         │
│ └─ showToast('Lista zerada')               │
└────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ useShoppingList.resetAll()                              │
│ → useItemOperations.resetAll()                          │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ const batch = writeBatch(getDb())                       │
│ items.forEach((it) => {                                 │
│   batch.update(                                         │
│     doc("salas", listId, "items", it.id),              │
│     { status: 'pending' }                              │
│   )                                                     │
│ })                                                      │
│ await batch.commit()                                    │
└─────────────────────────────────────────────────────────┘
        │
        ▼
        [ENVIANDO PARA FIRESTORE]
        │
        ▼
┌────────────────────────────────────────────────┐
│ Firestore Database                             │
│                                                │
│ salas/{salaId}/items/{item1}                   │
│   { status: 'pending' } ← UPDATE               │
│                                                │
│ salas/{salaId}/items/{item2}                   │
│   { status: 'pending' } ← UPDATE               │
│                                                │
│ salas/{salaId}/items/{item3}                   │
│   { status: 'pending' } ← UPDATE               │
│                                                │
│ ... [TUDO ATÔMICA - TUDO OU NADA] ...         │
└────────────────────────────────────────────────┘
        │
        ▼
        [REALTIME SYNC DISPARADO]
        │
        ▼
┌──────────────────────────────────────────────┐
│ useFirebaseSync.ts                           │
│ onSnapshot(collection("salas", id, "items"),│
│   (querySnap) => {                           │
│     const items = querySnap.docs.map(...)    │
│     setItems(items) ◄ STATE UPDATED         │
│   }                                          │
│ )                                            │
└──────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────┐
│ useShoppingListStats (re-calcula)            │
│                                              │
│ items agora todos com status='pending'       │
│                                              │
│ stats = {                                    │
│   pending: total,     ◄ (muda)              │
│   bought: 0,          ◄ (zera)              │
│   skip: 0,            ◄ (muda)              │
│   total: total,                              │
│   progress: 0%,       ◄ (zera)              │
│   spent: 0,           ◄ (zera)              │
│   projected: ...      ◄ (recalcula)         │
│ }                                            │
└──────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────┐
│ ShoppingApp RERENDERIZA                      │
│ ├─ Header              [Stats atualizados]   │
│ ├─ AddForm             [mesmo]               │
│ ├─ CategorySection     [Items re-renderizados│
│ │                       todos com checkbox   │
│ │                       desmarcado]          │
│ └─ BottomBar           [mesmo]               │
└──────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────┐
│ Toast exibido: "Lista zerada"                │
└──────────────────────────────────────────────┘
```

---

## 3. Fluxo de Mudança de View (Navegação)

```
USUÁRIO CLICA EM ITEM DA SIDEBAR
                │
                ▼
        ┌───────────────────────┐
        │ AppSidebar.tsx        │
        │ onClick={() => {       │
        │   onNavigate(viewId)   │
        │   onOpenChange(false)  │
        │ }}                     │
        └───────────────────────┘
                │
                ▼
        [Callback vem de ShoppingApp]
                │
                ▼
        ┌────────────────────────────┐
        │ ShoppingApp.tsx            │
        │ <AppSidebar               │
        │   ...                      │
        │   onNavigate={state.views.set}
        │ />                         │
        └────────────────────────────┘
                │
                ▼
        ┌────────────────────────────┐
        │ state.views.set(viewId)    │
        │                            │
        │ setView('history') ◄ ex.   │
        └────────────────────────────┘
                │
                ▼
        [state.views.isHistory muda]
                │
                ▼
        ┌──────────────────────────────┐
        │ ShoppingApp (120-188)         │
        │                              │
        │ {state.views.isList && ...}  │
        │ {state.views.isReport && ...}│
        │ {state.views.isFinalize && ...}
        │ {state.views.isHistory && ...} ◄ AGORA VERDADEIRO
        │ {state.views.isYear && ...}  │
        │ {state.views.isSettings && ...}
        └──────────────────────────────┘
                │
                ▼
        ┌────────────────────────────────────┐
        │ <ShoppingAppHistoryView           │
        │   list={list}                     │
        │   onBack={() => views.set('list')}│
        │   onMenuClick={...}               │
        │   onRemoveRecord={...}            │
        │ />                                │
        └────────────────────────────────────┘
                │
                ▼
        ┌──────────────────────────────┐
        │ ShoppingAppHistoryView.tsx   │
        │ (arquivo em ShoppingAppViews)│
        │                              │
        │ <SecondaryHeader             │
        │   title="Histórico"          │
        │ />                           │
        │ <HistoryView                 │
        │   history={list.history}     │
        │   onRemoveRecord={...}       │
        │ />                           │
        └──────────────────────────────┘
                │
                ▼
        ┌────────────────────────────────┐
        │ HistoryView.tsx (83 linhas)   │
        │                               │
        │ Renderiza timeline dos meses  │
        │ finalizados                   │
        │                               │
        │ history.map((rec) => (        │
        │   <article key={rec.id}>      │
        │     {rec.monthName}           │
        │     {formatBRL(rec.totalSpent)}│
        │   </article>                  │
        │ ))                            │
        └────────────────────────────────┘
```

---

## 4. Fluxo de Atualização Real-time

```
USUÁRIO INTERAGE COM UM ITEM
                │
        ┌───────┴────────────┐
        ▼                    ▼
    [Marcar Comprado]   [Deletar Item]
        │                    │
        ▼                    ▼
    toggleBought()       removeItem()
        │                    │
        └────────┬───────────┘
                 ▼
    ┌───────────────────────────────────┐
    │ useItemOperations (352 linhas)    │
    │                                   │
    │ updateDoc(itemRef, {...})         │
    │ ou                                │
    │ deleteDoc(itemRef)                │
    └───────────────────────────────────┘
                 ▼
    ┌───────────────────────────────────┐
    │ Firestore Database                │
    │                                   │
    │ salas/{salaId}/items/{itemId}     │
    │ ├─ UPDATE: status='bought'        │
    │ │   ou                            │
    │ │ DELETE: documento removido      │
    │                                   │
    └───────────────────────────────────┘
                 ▼
    ┌────────────────────────────────────────┐
    │ Firestore Real-time Listener           │
    │                                        │
    │ onSnapshot(items collection, (snap) => │
    │   setItems(snap.docs.map(...))         │
    │ )                                      │
    │                                        │
    │ [Dispara automaticamente]              │
    └────────────────────────────────────────┘
                 ▼
    ┌───────────────────────────────────────┐
    │ useShoppingListStats                  │
    │                                       │
    │ useMemo(() => {                       │
    │   // Recalcula stats instantaneamente │
    │   return {                            │
    │     pending: ...,                     │
    │     bought: ..., ◄ ATUALIZADO        │
    │     skip: ...,                        │
    │     progress: ..., ◄ ATUALIZADO      │
    │     spent: ..., ◄ ATUALIZADO         │
    │   }                                   │
    │ }, [items, categories])               │
    └───────────────────────────────────────┘
                 ▼
    ┌────────────────────────────────────┐
    │ ShoppingApp Rerenderiza             │
    │                                    │
    │ Props atualizadas:                 │
    │ ├─ list.stats                      │
    │ ├─ list.items                      │
    │ ├─ list.itemsByCategory            │
    │                                    │
    │ [Componentes filhos recebem]        │
    └────────────────────────────────────┘
                 ▼
    ┌────────────────────────────────────┐
    │ Header                             │
    │ ├─ stats.bought (ATUALIZADO)      │
    │ ├─ stats.progress (ATUALIZADO)    │
    │ └─ badges                          │
    │                                    │
    │ CategorySection                    │
    │ ├─ items re-renderizados           │
    │ └─ contadores atualizados          │
    │                                    │
    │ ItemRow (para item modificado)     │
    │ ├─ Status visual atualizado        │
    │ └─ Checkbox marcado/desmarcado    │
    └────────────────────────────────────┘
```

---

## 5. Fluxo de Finalização de Mês

```
USUÁRIO NAVEGA PARA "FINALIZAR MÊS"
                │
                ▼
        state.views.set('finalize')
                │
                ▼
    ┌───────────────────────────────┐
    │ ShoppingAppFinalizeView       │
    │                               │
    │ <button                       │
    │   onClick={onFinalizeMonth}   │
    │ >                             │
    │   Finalizar Mês Atual         │
    │ </button>                     │
    └───────────────────────────────┘
                │
                ▼
        handleFinalizeMonth()
        (useShoppingAppHandlers)
                │
                ▼
    ┌─────────────────────────────────┐
    │ list.finalizeCurrentMonth()     │
    │ → useHistoryManagement          │
    └─────────────────────────────────┘
                │
                ▼
    ┌──────────────────────────────────────────┐
    │ finalizeMonth(monthKey, items, ...)      │
    │                                          │
    │ 1. isFutureMonth(monthKey)?              │
    │    → return { kind: 'future' }           │
    │                                          │
    │ 2. buildMonthSnapshot(monthKey, items)   │
    │    → Calcula:                            │
    │       ├─ totalSpent (price*qty BOUGHT)   │
    │       ├─ totalProjected (all items)      │
    │       ├─ categoryTotals                  │
    │       └─ topCategory                     │
    │                                          │
    │ 3. snapshot.itemsCount === 0?            │
    │    → return { kind: 'empty' }            │
    │                                          │
    │ 4. history.find(monthKey)?               │
    │    AND !force?                           │
    │    → return { kind: 'exists' }           │
    │       [Modal pede confirmação]           │
    │                                          │
    │ 5. Salvar em Firestore                   │
    │    setDoc(doc("salas", id, "historico",  │
    │             monthKey), snapshot)         │
    │                                          │
    │ 6. return { kind: 'saved' }              │
    └──────────────────────────────────────────┘
                │
                ▼
        ┌────────────────────────┐
        │ Firestore Atualiza     │
        │                        │
        │ salas/{id}/historico/  │
        │         2026-04        │
        │                        │
        │ {                      │
        │   monthName: "...",    │
        │   totalSpent: 1234.56, │
        │   totalProjected: ..., │
        │   categoryTotals: {...}│
        │ }                      │
        └────────────────────────┘
                │
                ▼
        [Real-time listener disparado]
                │
                ▼
    ┌─────────────────────────────────┐
    │ useFirebaseSync                 │
    │ onSnapshot(historico)           │
    │ setHistory([...nova snapshot]) │
    └─────────────────────────────────┘
                │
                ▼
    ┌──────────────────────────────────────┐
    │ useHistoryManagement.getYearSummary()│
    │ (recalcula agregado anual)           │
    │                                      │
    │ history.filter(h => h.id.startsWith │
    │   ('2026-')).map(...)               │
    │                                      │
    │ Retorna: YearSummary atualizado      │
    └──────────────────────────────────────┘
                │
                ▼
    ┌───────────────────────────────────┐
    │ [Modal Pergunta]                  │
    │                                   │
    │ "Deseja limpar a lista?"          │
    │                                   │
    │ [SIM] → clearAll()                │
    │ [NÃO] → Nada acontece             │
    └───────────────────────────────────┘
                │
    ┌───────────┴──────────┐
    ▼                      ▼
  [SIM]                  [NÃO]
    │                      │
    ▼                      ▼
clearAll()         [Permanecer na mesma view]
    │
    ▼
writeBatch()
items.forEach(it => batch.delete(...))
batch.commit()
    │
    ▼
[items deletados do Firestore]
    │
    ▼
[Real-time sync: setItems([])]
    │
    ▼
[Tela atualiza: lista vazia]
```

---

## 6. Arquitetura de Camadas - Fluxo Vertical

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    PRESENTATION LAYER                           │
│                    (React Components)                           │
│                                                                 │
│  ┌────────────────────────────────────────────────────────┐   │
│  │ ShoppingApp.tsx (orquestrador)                         │   │
│  │                                                        │   │
│  │ ├─ AppSidebar (navegação) ◄─ state.views.current    │   │
│  │                                                        │   │
│  │ └─ Views renderizadas condicionalmente:              │   │
│  │   ├─ ShoppingAppListView                             │   │
│  │   ├─ ShoppingAppReportView                           │   │
│  │   ├─ ShoppingAppFinalizeView                         │   │
│  │   ├─ ShoppingAppHistoryView                          │   │
│  │   ├─ ShoppingAppYearView                             │   │
│  │   └─ ShoppingAppSettingsView                         │   │
│  │                                                        │   │
│  │ ├─ ShoppingAppModals (confirmações)                  │   │
│  │ └─ Toast (feedback)                                  │   │
│  └────────────────────────────────────────────────────────┘   │
│                          ▲                                      │
│              Props       │      Callbacks                       │
│              Data        │      Actions                         │
│              State       │      Events                          │
│                          │                                      │
├──────────────────────────┼───────────────────────────────────────┤
│                          │                                      │
│                    LOGIC LAYER                                 │
│                 (Custom React Hooks)                           │
│                                                                │
│  ┌────────────────────────────────────────────────────────┐   │
│  │ useShoppingList() [ORQUESTRADOR]                       │   │
│  │                                                        │   │
│  │ Compõe e expõe:                                       │   │
│  │ ├─ useShoppingAppState()                              │   │
│  │ │  └─ Gerencia: views, modals, sidebar state          │   │
│  │ │                                                     │   │
│  │ ├─ useFeedback()                                      │   │
│  │ │  └─ Toast, online/offline, syncing status          │   │
│  │ │                                                     │   │
│  │ ├─ useRoomManagement()                                │   │
│  │ │  └─ createRoom, joinRoom, leaveRoom, migrate       │   │
│  │ │                                                     │   │
│  │ ├─ useFirebaseSync()                                  │   │
│  │ │  └─ 4 onSnapshot listeners (read-only)             │   │
│  │ │                                                     │   │
│  │ ├─ useItemOperations()                                │   │
│  │ │  └─ add, remove, update, toggle, reset, clear      │   │
│  │ │                                                     │   │
│  │ ├─ useCategoryManagement()                            │   │
│  │ │  └─ add, remove, set, reset preferences             │   │
│  │ │                                                     │   │
│  │ ├─ useBaseListManagement()                            │   │
│  │ │  └─ save, load, clear template                      │   │
│  │ │                                                     │   │
│  │ ├─ useHistoryManagement()                             │   │
│  │ │  └─ finalize, remove, clear, get summary            │   │
│  │ │                                                     │   │
│  │ └─ useShoppingListStats()                             │   │
│  │    └─ Computed: stats, itemsByCategory, reports       │   │
│  └────────────────────────────────────────────────────────┘   │
│                          ▲                                      │
│              Read/Write  │      Mutations                       │
│              Operations  │      Subscriptions                   │
│                          │                                      │
├──────────────────────────┼───────────────────────────────────────┤
│                          │                                      │
│                    DATA LAYER                                  │
│                  (Firebase Firestore)                          │
│                                                                │
│  ┌────────────────────────────────────────────────────────┐   │
│  │ Firestore Database Structure                          │   │
│  │                                                        │   │
│  │ salas/{salaId}                                         │   │
│  │ ├── categories[]                                       │   │
│  │ ├── customCategories{}                                │   │
│  │ │                                                     │   │
│  │ ├── items/{itemId}                                    │   │
│  │ │  ├── name, categoryId, qty, status, price          │   │
│  │ │  └── createdAt, ownerId                            │   │
│  │ │                                                     │   │
│  │ ├── listaBase/{idx}                                   │   │
│  │ │  └── name, categoryId, qty                         │   │
│  │ │                                                     │   │
│  │ └── historico/{monthKey}  [YYYY-MM]                  │   │
│  │    ├── monthName, totalSpent, totalProjected         │   │
│  │    ├── categoryTotals{}                              │   │
│  │    └── topCategoryId?, topCategoryName?              │   │
│  │                                                        │   │
│  │ [Real-time via onSnapshot]                           │   │
│  │ [Mutations via setDoc/updateDoc/deleteDoc/writeBatch]│   │
│  └────────────────────────────────────────────────────────┘   │
│                                                                │
└─────────────────────────────────────────────────────────────────┘
```

---

## 7. Fluxo de Detecção de Mudança de Mês

```
APLICAÇÃO INICIA
        │
        ▼
┌─────────────────────────────────────┐
│ useHistoryManagement()              │
│                                     │
│ useEffect(() => {                   │
│   const current = getCurrentMonthKey() │
│   const saved = storage.get("MONTH")│
│                                     │
│   if (!saved) {                     │
│     storage.set("MONTH", current)   │
│     return                          │
│   }                                 │
│                                     │
│   if (saved !== current) {          │
│     setMonthChanged(true)  ◄────┐   │
│   }                            │   │
│ }, [])                         │   │
└─────────────────────────────────────┘│
                                       │
DIAS PASSAM...    MÊS MUDA: 04 → 05  │
        │                              │
        ▼                              │
┌─────────────────────────────────────┐│
│ App.tsx re-monta ou listener ativa  ││
│                                     ││
│ getCurrentMonthKey() agora retorna  ││
│ "2026-05" em vez de "2026-04"       ││
└─────────────────────────────────────┘│
        │                              │
        ▼                              │
┌──────────────────────────────────────┐
│ monthChanged = true                  │
│                                      │
│ list.monthChanged propagado até:    │
│ ShoppingApp.tsx                      │
└──────────────────────────────────────┘
        │
        ▼
┌────────────────────────────────────┐
│ ShoppingAppModals                  │
│                                    │
│ <Modal                             │
│   open={monthChanged}              │
│   title="Mês Mudou"                │
│   onConfirm={() =>                 │
│     acknowledgeMonthChange(true)   │
│   }                                │
│   onCancel={() =>                  │
│     acknowledgeMonthChange(false)  │
│   }                                │
│ />                                 │
│                                    │
│ "Deseja limpar a lista?"           │
│ [SIM]  [NÃO]                       │
└────────────────────────────────────┘
        │
    ┌───┴───┐
    ▼       ▼
  [SIM]   [NÃO]
    │       │
    ▼       ▼
resetItems() │
    │        ▼
    └───────→ acknowledgeMonthChange()
             │
             ▼
        ┌─────────────────────────────────┐
        │ storage.set("MONTH", current)   │
        │ setMonthChanged(false)           │
        └─────────────────────────────────┘
             │
             ▼
        [Modal Fecha]
        [Novo mês reconhecido]
```

---

## 8. Mapa de Dependências de Hooks

```
useShoppingList (principal)
├── useFeedback
│   ├── isOnline (detecção)
│   └── isSyncing (detecção)
│
├── useRoomManagement
│   └── localStorage: "LIST_ID", "MONTH"
│
├── useFirebaseSync
│   └── Firebase Listeners (4):
│       ├─ salas doc
│       ├─ items collection
│       ├─ listaBase collection
│       └─ historico collection
│
├── useItemOperations
│   ├── Depends on: items, customCategories, sharedListId, ready
│   ├── guessCategory (utils)
│   └── Firebase: setDoc, updateDoc, deleteDoc, writeBatch
│
├── useCategoryManagement
│   ├── Depends on: items, categories, customCategories, sharedListId, ready
│   └── Firebase: updateDoc
│
├── useBaseListManagement
│   ├── Depends on: items, baseList, sharedListId, ready
│   └── Firebase: setDoc, deleteDoc, writeBatch
│
├── useHistoryManagement
│   ├── Depends on: items, categories, history, sharedListId, ready
│   ├── localStorage: "MONTH"
│   ├── Firebase: setDoc, deleteDoc, writeBatch
│   └── dateUtils: getCurrentMonthKey, formatMonth, isFutureMonth
│
└── useShoppingListStats
    ├── Depends on: items, categories
    ├── useMemo para otimização
    └── Outputs: stats, itemsByCategory, categoryReports


useShoppingAppState (UI state)
├── view (useState)
├── modals (useState)
└── sidebar (useState)


useShoppingAppHandlers (business logic)
├── Depends on: list (useShoppingList result)
├── showToast (callback)
└── Handlers:
    ├─ handleAdd
    ├─ handleConfirmReset
    ├─ handleCreateCategory
    ├─ handleConfirmRemove
    ├─ handleExportPDF
    ├─ handleCopyCode
    ├─ handleLeaveList
    ├─ handleSaveAsBase
    ├─ handleLoadFromBaseConfirmed
    ├─ handleClearBase
    ├─ handleFinalizeMonth
    ├─ handleConfirmOverwrite
    ├─ handleConfirmClearAfterFinalize
    ├─ handleRemoveHistoryRecord
    ├─ handleResetCustomCategories
    ├─ handleRemoveCategory
    ├─ handleMigrateData
    └─ handleSkipMigration
```

