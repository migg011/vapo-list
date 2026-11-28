# Arquitetura do ShoppingApp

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

## Visão Geral

O `ShoppingApp.tsx` foi refatorado de um monolito de 586 linhas para uma arquitetura modular e composável. Cada responsabilidade está isolada em seu próprio módulo.

## Estrutura de Arquivos

```
src/components/ShoppingApp/
├── ShoppingApp.tsx                 # Orquestrador (210 linhas)
├── ShoppingAppModals.tsx           # Renderização de modals (310 linhas)
├── ShoppingAppListView.tsx         # View principal (79 linhas)
├── ShoppingAppReportView.tsx       # View de relatório (29 linhas)
├── ShoppingAppViews.tsx            # Views adicionais (160 linhas)
├── useShoppingAppState.ts          # State centralizado (67 linhas)
├── useShoppingAppHandlers.ts       # Business logic (214 linhas)
└── ShoppingApp.module.css          # Estilos
```

## Responsabilidades de Cada Módulo

### ShoppingApp.tsx - Orquestrador Principal

**Responsabilidade:** Composição e fluxo geral.

```typescript
export default function ShoppingApp() {
  // - Inicializa hooks
  // - Gerencia sincronização (migration modal)
  // - Renderiza views condicionalmente
  // - Conecta componentes
}
```

**O que NÃO faz:**
- ❌ Cálculos (delegado a `useShoppingList`)
- ❌ Validação (delegado a handlers)
- ❌ Manipulação de estado complexo (delegado a `useShoppingAppState`)
- ❌ Renderização de modals em linha (delegado a `ShoppingAppModals`)

**Tamanho:** 210 linhas (64% menor que original)

---

### useShoppingAppState.ts - Estado de UI Centralizado

**Responsabilidade:** Gerenciar estado de UI (modals, views, filtros).

```typescript
export function useShoppingAppState() {
  return {
    modals: {
      reset: { open, setOpen },
      newCategory: { open, name, setOpen, setName },
      removeItem: { open, item, setItem },
      // ... 5 modals
    },
    views: {
      current: 'list' | 'report' | ...,
      set: setView,
      isList, isReport, // helpers
    },
    sidebar: { open, setOpen },
    filters: { yearSelected, setYearSelected },
  };
}
```

**Benefícios:**
- Estado agrupado por domínio
- Sem `useState` espalhado no componente
- Fácil entender o estado total da UI
- Reutilizável em testes

---

### useShoppingAppHandlers.ts - Lógica de Negócio

**Responsabilidade:** Encapsular handlers complexos e orquestra de operações.

```typescript
export function useShoppingAppHandlers(list, showToast, ...) {
  return {
    // Add
    handleAdd: (name, fallback) => {...},
    
    // Reset & Categories
    handleConfirmReset: () => {...},
    handleCreateCategory: (name) => {...},
    
    // Base List
    handleSaveAsBase: () => {...},
    handleLoadFromBaseConfirmed: () => {...},
    
    // Month Finalization
    handleFinalizeMonth: (onOverwrite, onSetClear) => {...},
    
    // Migration
    handleMigrateData: async () => {...},
    
    // Item handlers (mapeados)
    itemHandlers: {
      onToggleBought, onToggleSkip, onUpdateQty, ...
    }
  };
}
```

**Benefícios:**
- Lógica centralizada e testável
- Sem JSX
- Sem estado (stateless, puro)
- Fácil reutilizar em testes

---

### ShoppingAppModals.tsx - Renderização de Modals

**Responsabilidade:** Renderizar todos os 8 modals da aplicação.

```typescript
export function ShoppingAppModals({
  // Migration modal props
  migrationOpen, migrationData, onMigrateConfirm,
  
  // Reset modal props
  resetOpen, onResetConfirm,
  
  // ... props dos 6 outros modals
}) {
  return (
    <>
      <Modal ... /> {/* Migration */}
      <Modal ... /> {/* Reset */}
      <Modal ... /> {/* New Category */}
      {/* ... 5 modals */}
    </>
  );
}
```

**Benefícios:**
- Centraliza 310 linhas de JSX de modals
- Componente puro (sem estado interno)
- Fácil adicionar/remover modals
- Props bem definidas e documentadas

---

### ShoppingAppListView.tsx - View Principal

**Responsabilidade:** Renderizar a view de lista de compras.

```typescript
export function ShoppingAppListView({
  list, onMenuClick, onAdd, itemHandlers, ...
}) {
  return (
    <>
      <Header ... />
      <AddForm ... />
      <main>
        {/* Items by category */}
      </main>
      <BottomBar ... />
    </>
  );
}
```

**O que faz:**
- Header com stats
- Formulário de adição
- Lista de itens agrupados por categoria
- Bottom bar com ações

**Tamanho:** 79 linhas (simples e focado)

---

### ShoppingAppReportView.tsx - View de Relatório

**Responsabilidade:** Renderizar relatório financeiro.

**Tamanho:** 29 linhas

---

### ShoppingAppViews.tsx - Views Adicionais

**Responsabilidade:** Renderizar 4 views:
- `ShoppingAppFinalizeView` - Finalizar mês
- `ShoppingAppHistoryView` - Histórico
- `ShoppingAppYearView` - Resumo anual
- `ShoppingAppSettingsView` - Configurações

**Total:** 160 linhas (4 views, ~40 linhas cada)

---

## Fluxo de Dados

```
ShoppingApp.tsx
  ├─ useShoppingList()           [Hook: dados e operações]
  ├─ useShoppingAppState()       [Hook: estado de UI]
  ├─ useShoppingAppHandlers()    [Hook: handlers]
  │
  ├─ AppSidebar
  │   └─ Callbacks: onNavigate, onExportPDF, onLeaveList
  │
  ├─ ShoppingAppListView
  │   ├─ Header
  │   ├─ AddForm
  │   ├─ CategorySection
  │   └─ BottomBar
  │
  ├─ ShoppingApp[View]
  │   └─ SecondaryHeader + Conteúdo (Report/Finalize/History/Year/Settings)
  │
  ├─ ShoppingAppModals
  │   └─ 8 modals (Migration, Reset, NewCategory, RemoveItem, etc)
  │
  └─ Toast [Feedback visual]
```

## Como Estender?

### Adicionar um novo Modal

1. Criar estado em `useShoppingAppState.ts`:
   ```typescript
   const [newModal, setNewModal] = useState(false);
   ```

2. Adicionar prop em `ShoppingAppModals.tsx`:
   ```typescript
   <Modal open={newModalOpen} ...>
     {/* Content */}
   </Modal>
   ```

3. Chamar no `ShoppingApp.tsx`:
   ```typescript
   <ShoppingAppModals
     newModalOpen={state.modals.newModal.open}
     onNewModalClose={...}
   />
   ```

### Adicionar um novo Handler

1. Implementar em `useShoppingAppHandlers.ts`:
   ```typescript
   const handleNewAction = () => {
     // Lógica...
     showToast('Sucesso!');
   };
   ```

2. Retornar do hook
3. Usar no `ShoppingApp.tsx` ou em qualquer view

### Adicionar uma nova View

1. Criar componente `ShoppingApp[ViewName]View.tsx`
2. Adicionar case no `state.views`
3. Renderizar condicionalmente no `ShoppingApp.tsx`

---

## Métricas de Melhoria

| Métrica | Antes | Depois | Ganho |
|---------|-------|--------|-------|
| Linhas do ShoppingApp | 586 | 210 | -64% |
| Componentes isolados | 1 | 6 | +500% |
| Handlers centralizados | Não | Sim | ✓ |
| Estado espalhado | 13 useState | 1 hook | -93% |
| Testabilidade | Baixa | Alta | ✓ |
| Reusabilidade | Baixa | Alta | ✓ |

---

## Testes

Cada módulo pode ser testado isoladamente:

```typescript
// Testar handler
const handlers = useShoppingAppHandlers(mockList, mockShowToast);
expect(handlers.handleAdd('Pão', 'Padaria')).toBeDefined();

// Testar state
const state = useShoppingAppState();
expect(state.modals.reset.open).toBe(false);

// Testar modal rendering
render(<ShoppingAppModals {...props} />);
expect(screen.getByText('Zerar a lista?')).toBeInTheDocument();
```

---

## Conclusão

O `ShoppingApp` agora segue o **princípio de responsabilidade única (SRP)**:

- **ShoppingApp.tsx** → Orquestração
- **useShoppingAppState.ts** → Gerenciamento de UI
- **useShoppingAppHandlers.ts** → Lógica de negócio
- **ShoppingAppModals.tsx** → Renderização de modals
- **ShoppingAppListView.tsx** → View de lista
- **ShoppingAppViews.tsx** → Views adicionais

Cada mudança é localizada, sem efeitos colaterais. O código é mais fácil de entender, testar e estender.
