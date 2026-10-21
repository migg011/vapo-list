# GUIA RÁPIDO - VapoList Architecture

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

## Localização Rápida dos Componentes

### Por Responsabilidade

#### NAVEGAÇÃO E VIEWS
```
src/components/AppSidebar/AppSidebar.tsx (132 linhas)
  └─ 6 Views: list, report, finalize, history, year, settings

src/components/ShoppingApp/ShoppingApp.tsx (249 linhas)
  └─ Orquestrador central que renderiza views condicionalmente
```

#### HISTÓRICO
```
src/components/HistoryView/HistoryView.tsx (83 linhas)
  └─ Timeline visual dos meses finalizados
  └─ Dados vêm de: list.history

src/components/FinalizeMonthView/FinalizeMonthView.tsx (95 linhas)
  └─ Interface para finalizar mês
  └─ Chama: onFinalizeMonth() → handleFinalizeMonth()

src/hooks/templates/useHistoryManagement.ts (287 linhas)
  └─ Lógica de finalização, detecção de mudança de mês
  └─ Integração direta com Firestore: salas/{id}/historico/{monthKey}
```

#### CONFIGURAÇÕES
```
src/components/SettingsPanel/SettingsPanel.tsx (202+ linhas)
  └─ Lista base, categorias, tema, exportação PDF
  └─ Handlers:
     ├─ onSaveAsBase: useBaseListManagement.saveAsBase()
     ├─ onLoadFromBase: useBaseListManagement.loadFromBase()
     ├─ onClearBase: useBaseListManagement.clearBase()
     ├─ onResetPreferences: useCategoryManagement.resetCustomCategories()
     └─ onRemoveCategory: useCategoryManagement.removeCategory()
```

#### LISTA PRINCIPAL
```
src/components/ShoppingApp/ShoppingAppListView.tsx (99 linhas)
  ├─ Header.tsx: Stats (pending, bought, progress)
  ├─ AddForm.tsx: Input de novos items
  ├─ CategorySection.tsx: Agrupa items por categoria
  ├─ ItemRow.tsx: Item individual com actions
  └─ BottomBar.tsx: Botão "Zerar Lista Manualmente"
     └─ Clique → state.modals.reset.setOpen(true)
     └─ Confirmação → handleConfirmReset() → list.resetAll()
```

---

## Fluxo "Zerar Lista" - Passo a Passo

### 1️⃣ UI Trigger
```
BottomBar.tsx (linha 10)
└─ <button onClick={onReset}>
   └─ onReset vem de ShoppingAppListView (linha 126)
      └─ onRequestReset={() => state.modals.reset.setOpen(true)}
```

### 2️⃣ Modal Confirmação
```
ShoppingAppModals.tsx (linha 100+)
└─ <Modal open={resetOpen} onConfirm={onResetConfirm} />
```

### 3️⃣ Handler
```
useShoppingAppHandlers.ts (linha 38-42)
└─ handleConfirmReset = () => {
     list.resetAll();
     showToast('Lista zerada');
   }
```

### 4️⃣ Hook de Operação
```
useItemOperations.ts (linha 310-324)
└─ resetAll = async () => {
     const batch = writeBatch(getDb());
     items.forEach((it) => {
       batch.update(itemRef, { status: 'pending' });
     });
     await batch.commit();
   }
```

### 5️⃣ Firestore Atualiza
```
Database: salas/{salaId}/items/{itemId}
└─ Todos recebem: { status: 'pending' }
```

### 6️⃣ Real-time Sync
```
useFirebaseSync.ts
└─ onSnapshot dispara
└─ setItems([...])
└─ useShoppingListStats recalcula
   └─ stats.bought = 0
   └─ stats.pending = total
   └─ stats.progress = 0%
```

### 7️⃣ Renderização
```
ShoppingApp rerenderiza
└─ CategorySection renderiza items
   └─ Todos com status='pending'
   └─ Checkboxes desmarcados
```

---

## Hooks Principais - Responsabilidades

### Camada Core (Infraestrutura)

#### useRoomManagement (419 linhas)
```
Responsabilidades:
├─ createRoom() → Gera listId, cria sala
├─ joinRoom(code) → Entra em sala existente
├─ leaveRoom() → Sai da sala
├─ migrateLocalData() → Migra localStorage → Firestore (atomic)
└─ skipMigration() → Pula migração

Firestore touches:
├─ CREATE: setDoc(doc("salas", listId), {...})
├─ READ: getDoc para validações
└─ WRITE: writeBatch para migração
```

#### useFirebaseSync (226 linhas)
```
Responsabilidades:
├─ Ativar 4 onSnapshot listeners
├─ Normalizar dados
├─ Gerenciar loading flags
└─ NÃO fazer mutações

Listeners:
├─ salas/{id} → categories, customCategories
├─ salas/{id}/items → items[]
├─ salas/{id}/listaBase → baseList[]
└─ salas/{id}/historico → history[]
```

### Camada Items (Operações)

#### useItemOperations (352 linhas)
```
Responsabilidades:
├─ addItem(name, fallback) → Cria/mescla item
├─ removeItem(id) → Deleta item
├─ updateQty(id, delta) → Atualiza quantidade
├─ updatePrice(id, price) → Atualiza preço
├─ toggleBought(id) → Marca como comprado
├─ toggleSkip(id) → Marca como pulado
├─ resetAll() ← ZERAR LISTA (mantém items, status→pending)
└─ clearAll() ← LIMPAR LISTA (deleta tudo)

Firestore touches:
├─ CREATE: setDoc para novos items
├─ UPDATE: updateDoc para existentes
├─ DELETE: deleteDoc para remover
└─ BATCH: writeBatch para operações em massa
```

#### useCategoryManagement
```
Responsabilidades:
├─ addCategory(name)
├─ removeCategory(id)
├─ setItemCategory(itemId, categoryId)
└─ resetCustomCategories()

Firestore touches:
└─ UPDATE: updateDoc em salas/{id} com novo categories[]
```

### Camada Templates (Dados Persistidos)

#### useHistoryManagement (287 linhas)
```
Responsabilidades:
├─ finalizeCurrentMonth() → Cria snapshot e salva
├─ removeHistoryRecord(id) → Deleta registro
├─ clearHistory() → Deleta todo histórico
├─ getYearSummary(year) → Calcula agregado anual
├─ detectMonthChange() → Detecta virada de mês
└─ acknowledgeMonthChange(clear) → Reconhece mudança

Firestore touches:
├─ CREATE: setDoc em salas/{id}/historico/{monthKey}
├─ DELETE: deleteDoc para remover registros
└─ READ: Dados sincronizados por useFirebaseSync
```

#### useBaseListManagement
```
Responsabilidades:
├─ saveAsBase() → Salva lista como template
├─ loadFromBase() → Carrega template
└─ clearBase() → Limpa template

Firestore touches:
├─ CREATE/UPDATE: setDoc em salas/{id}/listaBase/{idx}
└─ DELETE: deleteDoc para limpar
```

### Computed (Cálculos Memoizados)

#### useShoppingListStats
```
Responsabilidades:
├─ Calcular stats (pending, bought, skip, progress, spent, projected)
├─ Agrupar items por categoria
└─ Compilar relatório por categoria

Outputs:
├─ stats: ShoppingStats
├─ itemsByCategory: Array<{ category, items }>
└─ categoryReports: Array<CategoryReport>
```

---

## Estado de Navegação

### View Atual
```
useShoppingAppState.ts (67 linhas)

type SidebarView = 'list' | 'report' | 'finalize' | 'history' | 'year' | 'settings'

const [view, setView] = useState<SidebarView>('list');

return {
  views: {
    current: view,
    set: setView,
    isList: view === 'list',
    isReport: view === 'report',
    ... // etc
  }
}
```

### Renderização Condicional
```
ShoppingApp.tsx (linhas 120-188)

{state.views.isList && <ShoppingAppListView ... />}
{state.views.isReport && <ShoppingAppReportView ... />}
{state.views.isFinalize && <ShoppingAppFinalizeView ... />}
{state.views.isHistory && <ShoppingAppHistoryView ... />}
{state.views.isYear && <ShoppingAppYearView ... />}
{state.views.isSettings && <ShoppingAppSettingsView ... />}
```

---

## Modals - Estados

```
useShoppingAppState.ts (30-38)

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

### Renderizados em
```
ShoppingAppModals.tsx (310+ linhas)
```

---

## Firestore Schema Resumido

```
salas/{salaId}
├── [Doc Fields]
│   ├── categories: Category[]
│   └── customCategories: Record<key, categoryId>
│
├── items/{itemId}
│   ├── name, categoryId, qty, status, price
│   └── createdAt, ownerId (optional)
│
├── listaBase/{idx}
│   ├── name, categoryId, qty
│
└── historico/{monthKey}  [format: YYYY-MM]
    ├── monthName, totalSpent, totalProjected
    ├── categoryTotals: Record<categoryId, { spent, projected }>
    └── topCategoryId?, topCategoryName?
```

---

## Fluxo de Dados Resumido

```
1. DADOS ENTRAM
   Firestore onSnapshot
   └─ useFirebaseSync.ts
   └─ setItems, setCategories, etc

2. LÓGICA PROCESSA
   useShoppingList() orquestra:
   ├─ useItemOperations
   ├─ useCategoryManagement
   ├─ useHistoryManagement
   └─ useShoppingListStats

3. COMPONENTES RENDERIZAM
   ShoppingApp
   ├─ AppSidebar (navegação)
   ├─ [Renders conditional views]
   └─ ShoppingAppModals (confirmações)

4. USUÁRIO INTERAGE
   Clique → Handler → Mutation Hook → Firestore.update

5. DADOS ATUALIZAM
   Firestore triggers onSnapshot
   └─ Volta ao passo 1 (realtime)
```

---

## Checklist: Onde Encontrar Cada Coisa

### ✅ Preciso modificar navegação
```
→ AppSidebar.tsx (132 linhas)
→ useShoppingAppState.ts (67 linhas)
```

### ✅ Preciso adicionar nova view
```
→ Criar arquivo em ShoppingApp/ShoppingAppXxxView.tsx
→ Importar em ShoppingAppViews.tsx
→ Adicionar type em SidebarView
→ Adicionar botão em AppSidebar NAV_ITEMS
```

### ✅ Preciso modificar histórico
```
→ useHistoryManagement.ts (287 linhas) [Lógica]
→ HistoryView.tsx (83 linhas) [UI]
→ FinalizeMonthView.tsx (95 linhas) [UI]
```

### ✅ Preciso modificar "zerar lista"
```
→ BottomBar.tsx [Botão]
→ useItemOperations.ts linha 310 [resetAll()]
→ useShoppingAppHandlers.ts linha 38 [handleConfirmReset()]
→ ShoppingAppModals.tsx [Modal]
```

### ✅ Preciso adicionar modal
```
→ useShoppingAppState.ts [Adicionar estado]
→ ShoppingAppModals.tsx [Renderizar modal]
→ useShoppingAppHandlers.ts [Adicionar handler]
→ Chamar handler do componente apropriado
```

### ✅ Preciso sincronizar com Firestore
```
→ Escrever em: useItemOperations, useCategoryManagement, etc
→ Ler em: useFirebaseSync.ts (ouve com onSnapshot)
```

### ✅ Preciso modificar configurações
```
→ SettingsPanel.tsx (202+ linhas) [UI]
→ useShoppingAppHandlers.ts [Handlers]
→ Hooks específicos: useBaseListManagement, useCategoryManagement
```

---

## Performance Notes

### Memoização
```
useShoppingListStats → useMemo
useHistoryManagement.getYearSummary → useCallback
useItemOperations → useCallback para cada operação
```

### Atomicidade
```
writeBatch() usado em:
├─ resetAll() → Todos os items viram pending atomicamente
├─ clearAll() → Todos os items deletados atomicamente
├─ clearHistory() → Todo histórico deletado atomicamente
└─ migrateLocalData() → Migração completa atomicamente
```

### Real-time
```
onSnapshot listeners em:
├─ items collection
├─ sala doc (categories)
├─ baseList collection
└─ historico collection

Sem polling, sem delays!
```

---

## Type Safety

### Tipos Globais (src/types.ts)
```
Item, Category, ShoppingStats
BaseItem, HistoryRecord, YearSummary
AddItemResult, CategoryReport
```

### Tipos Específicos
```
UseShoppingListResult → src/components/ShoppingApp/types.ts
ItemHandlers → src/components/ShoppingApp/types.ts
SidebarView → src/components/AppSidebar/AppSidebar.tsx
```

---

## Environment Variables Necessárias

```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
```

Validação em: src/lib/firebase.ts (linha 27)

