# VapoList - Índice Completo de Documentação de Arquitetura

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

## 📚 Documentos Disponíveis

Foram criados 3 documentos completos de análise:

### 1. **ARCHITECTURE_DETAILED.md** (43 KB)
   - Análise completa e detalhada de toda a arquitetura
   - 8 seções cobrindo todos os aspectos
   - Ideal para: Entendimento profundo do sistema

   **Seções:**
   - Estrutura de componentes (com caminhos completos)
   - Hooks de dados (camada de lógica) - 9 hooks análisados
   - Estrutura Firestore (schema completo)
   - Fluxo de dados (inicialização e real-time)
   - Análise detalhada do fluxo "Zerar Lista" (7 steps)
   - Estado de navegação (6 views)
   - Mapa visual da arquitetura (ASCII art)
   - Resumo executivo

### 2. **QUICK_REFERENCE.md** (12 KB)
   - Guia rápido e prático
   - Referências rápidas por tarefa
   - Ideal para: Consulta rápida durante desenvolvimento

   **Conteúdo:**
   - Localização rápida de componentes por responsabilidade
   - Fluxo "Zerar Lista" em 7 passos
   - Resumo dos 8 hooks principais
   - Estado de navegação
   - Estados dos modals
   - Checklist: "Onde encontrar cada coisa?"
   - Notas de performance

### 3. **FLOW_DIAGRAMS.md** (41 KB)
   - Diagramas visuais em ASCII art
   - 8 fluxos distintos ilustrados
   - Ideal para: Visualização de fluxos

   **Diagramas:**
   1. Inicialização completa
   2. Fluxo "Zerar Lista" (detalhado)
   3. Mudança de view/navegação
   4. Atualização real-time
   5. Finalização de mês
   6. Arquitetura em camadas
   7. Detecção de mudança de mês
   8. Mapa de dependências de hooks

---

## 🎯 Quick Start - Por Caso de Uso

### Caso 1: "Preciso entender o fluxo 'Zerar Lista'"
- **Leia:** QUICK_REFERENCE.md → Seção "Fluxo Zerar Lista"
- **Depois:** FLOW_DIAGRAMS.md → Fluxo #2
- **Profundo:** ARCHITECTURE_DETAILED.md → Seção 5

### Caso 2: "Preciso adicionar uma nova view"
- **Leia:** QUICK_REFERENCE.md → Checklist "Preciso adicionar nova view"
- **Componentes:** ARCHITECTURE_DETAILED.md → Seção 1
- **Navegação:** ARCHITECTURE_DETAILED.md → Seção 6

### Caso 3: "Preciso modificar o histórico"
- **Referência:** QUICK_REFERENCE.md → "Preciso modificar histórico"
- **Componentes:** ARCHITECTURE_DETAILED.md → Seção 1 (HistoryView, FinalizeMonthView)
- **Hooks:** ARCHITECTURE_DETAILED.md → Seção 2.6 (useHistoryManagement)
- **Firestore:** ARCHITECTURE_DETAILED.md → Seção 3

### Caso 4: "Preciso adicionar um modal"
- **Checklist:** QUICK_REFERENCE.md → "Preciso adicionar modal"
- **Estado:** QUICK_REFERENCE.md → "Modals - Estados"
- **Implementação:** ARCHITECTURE_DETAILED.md → Seção 1 (ShoppingAppModals)

### Caso 5: "Preciso entender real-time sync"
- **Overview:** QUICK_REFERENCE.md → "Fluxo de Dados Resumido"
- **Detalhado:** FLOW_DIAGRAMS.md → Fluxo #4
- **Profundo:** ARCHITECTURE_DETAILED.md → Seção 4.2

### Caso 6: "Preciso modificar Firestore"
- **Schema:** QUICK_REFERENCE.md → "Firestore Schema Resumido"
- **Detalhes:** ARCHITECTURE_DETAILED.md → Seção 3
- **Pontos de integração:** ARCHITECTURE_DETAILED.md → Seção 7.4

---

## 📊 Resumo da Arquitetura

### Estrutura em 3 Camadas

```
┌─────────────────────────────────────┐
│  PRESENTATION (React Components)    │
│  ├─ ShoppingApp (orquestrador)     │
│  ├─ 6 Views (list, report, etc)    │
│  ├─ AppSidebar (navegação)         │
│  └─ 7 Modals                       │
└─────────────────────────────────────┘
            ▲ Props/Callbacks
            │
┌─────────────────────────────────────┐
│  LOGIC (9 Custom React Hooks)       │
│  ├─ useShoppingList (orquestrador) │
│  ├─ useRoomManagement (salas)      │
│  ├─ useFirebaseSync (real-time)    │
│  ├─ useItemOperations (CRUD items) │
│  ├─ useCategoryManagement (CRUD)   │
│  ├─ useBaseListManagement (CRUD)   │
│  ├─ useHistoryManagement (CRUD)    │
│  ├─ useShoppingListStats (computed)│
│  └─ useFeedback (toasts)           │
└─────────────────────────────────────┘
            ▲ Read/Write Ops
            │
┌─────────────────────────────────────┐
│  DATA (Firebase Firestore)          │
│  └─ salas/{salaId}                 │
│     ├─ items/*                      │
│     ├─ listaBase/*                  │
│     ├─ historico/*                  │
│     ├─ categories                   │
│     └─ customCategories             │
└─────────────────────────────────────┘
```

### Estados Gerenciados

```
1. ROOM STATE
   └─ sharedListId (localStorage)

2. DATA STATE (Real-time Firestore)
   ├─ items[]
   ├─ categories[]
   ├─ customCategories{}
   ├─ baseList[]
   └─ history[]

3. UI STATE (useState)
   ├─ currentView (6 options)
   ├─ sidebarOpen
   ├─ modalStates (7)
   └─ yearSelected

4. COMPUTED STATE
   ├─ stats
   ├─ itemsByCategory[]
   └─ categoryReports[]
```

---

## 🔄 Fluxos Principais

### 1. Inicialização
```
App → useShoppingList → useFirebaseSync → 4 listeners ativados
```

### 2. Adição de Item
```
Input → addItem() → setDoc → onSnapshot → stats recalculam → renderiza
```

### 3. Zerar Lista
```
Click → Modal → resetAll() → writeBatch(updateDoc) → onSnapshot → renderiza
```

### 4. Finalizar Mês
```
Click → buildSnapshot → setDoc(historico) → onSnapshot → renderiza
```

### 5. Navegar
```
Click menu → state.views.set() → renderização condicional muda
```

---

## 📍 Localizações Importantes

### Componentes Principais
- **Orquestrador:** `src/components/ShoppingApp/ShoppingApp.tsx` (249 linhas)
- **Navegação:** `src/components/AppSidebar/AppSidebar.tsx` (132 linhas)
- **Histórico:** `src/components/HistoryView/HistoryView.tsx` (83 linhas)
- **Finalização:** `src/components/FinalizeMonthView/FinalizeMonthView.tsx` (95 linhas)
- **Configurações:** `src/components/SettingsPanel/SettingsPanel.tsx` (202+ linhas)
- **Modals:** `src/components/ShoppingApp/ShoppingAppModals.tsx` (310+ linhas)

### Hooks Principais
- **Orquestrador:** `src/hooks/useShoppingList.ts` (203 linhas)
- **Salas:** `src/hooks/core/useRoomManagement.ts` (419 linhas)
- **Sync:** `src/hooks/core/useFirebaseSync.ts` (226 linhas)
- **Items:** `src/hooks/items/useItemOperations.ts` (352 linhas)
- **Histórico:** `src/hooks/templates/useHistoryManagement.ts` (287 linhas)

### "Zerar Lista" - Localização do Código
1. **Botão:** `src/components/BottomBar/BottomBar.tsx` (linha 10)
2. **Modal:** `src/components/ShoppingApp/ShoppingAppModals.tsx` (100+)
3. **Handler:** `src/components/ShoppingApp/useShoppingAppHandlers.ts` (linha 38)
4. **Implementação:** `src/hooks/items/useItemOperations.ts` (linha 310)

---

## 🔌 Firestore Integrations

### Pontos de Escrita
- **Items:** useItemOperations (add, update, delete)
- **Categorias:** useCategoryManagement (update)
- **Lista Base:** useBaseListManagement (save, load, clear)
- **Histórico:** useHistoryManagement (finalize, remove, clear)

### Pontos de Leitura
- **Sync:** useFirebaseSync (4 listeners em paralelo)
- **Stats:** useShoppingListStats (computed do items)

### Operações Atômicas
- **resetAll():** writeBatch - todos itens recebem status:pending
- **clearAll():** writeBatch - todos itens são deletados
- **migrateLocalData():** writeBatch - migração completa
- **clearHistory():** writeBatch - todo histórico deletado

---

## 🎨 Estado de Navegação

### Views Disponíveis (6 total)
```
type SidebarView = 'list' | 'report' | 'finalize' | 'history' | 'year' | 'settings'
```

### Modals Disponíveis (7 total)
```
- reset (zerar lista)
- newCategory (criar categoria)
- removeItem (confirmar remoção)
- confirmLoadBase (carregar template)
- overwriteMonth (sobrescrever mês)
- clearAfterFinalize (limpar pós-finalização)
- migration (dados migrados)
```

---

## 📈 Performance

### Memoização
- `useShoppingListStats` → `useMemo`
- `useHistoryManagement.getYearSummary` → `useCallback`
- Todos os handlers em `useShoppingAppHandlers` → `useCallback`

### Real-time sem Polling
- 4 `onSnapshot` listeners simultâneos
- Atualizações instantâneas
- Sem delays de sincronização

### Atomicidade
- Todas as operações em massa usam `writeBatch`
- Garantia de "tudo ou nada"
- Sem estados intermediários inconsistentes

---

## 🔐 Firestore Security Rules

```
salas/{salaId}
├── GET: autenticado
├── CREATE: autenticado + createdAt validado
├── UPDATE: apenas categories/customCategories
└── DELETE: bloqueado

items/{itemId}
├── READ: autenticado
├── CREATE/UPDATE: autenticado + validação de campos
└── DELETE: autenticado

historico/{monthKey}
├── READ: autenticado
├── CREATE: autenticado + monthKey matches YYYY-MM
└── UPDATE/DELETE: bloqueado
```

---

## 🚀 Começar a Usar Estes Documentos

### Passo 1: Leia o Quick Reference
```
QUICK_REFERENCE.md
├─ Localização Rápida (10 min)
├─ Fluxo Zerar Lista (5 min)
└─ Hooks Principais (15 min)
```

### Passo 2: Explore Flow Diagrams
```
FLOW_DIAGRAMS.md
├─ Inicialização (10 min)
├─ Seu caso de uso específico (10 min)
└─ Dependências (5 min)
```

### Passo 3: Aprofunde em ARCHITECTURE_DETAILED
```
ARCHITECTURE_DETAILED.md
├─ Seção relevante para seu caso (20 min)
├─ Ler código no VSCode (30 min)
└─ Experimentar (30+ min)
```

### Passo 4: Consulte como Referência
```
Mantenha QUICK_REFERENCE aberto em outra aba
Use FLOW_DIAGRAMS para validar fluxos
Consulte ARCHITECTURE_DETAILED para profundidade
```

---

## 📝 Notas Importantes

### resetAll() vs clearAll()
- **resetAll():** Mantém items, muda status para 'pending' (zerar lista)
- **clearAll():** Deleta todos os items (pós-finalização)

### monthKey Format
- Formato: `YYYY-MM` (ex: "2026-04")
- Usado como ID no Firestore
- Detectado automaticamente

### Real-time Listeners
- Disparados no `useEffect` de `useFirebaseSync`
- Ativos enquanto `sharedListId` existe
- Limpeza automática no cleanup

### Operações Atômicas
- Todas usam `writeBatch` para garantir consistency
- Falha em uma = falha em todas
- Sem corrupção de dados

---

## ✅ Checklist para Novo Dev

- [ ] Ler QUICK_REFERENCE.md (30 min)
- [ ] Estudar FLOW_DIAGRAMS.md (30 min)
- [ ] Explorar código no VSCode (1 hora)
- [ ] Fazer uma pequena mudança (teste)
- [ ] Consultar ARCHITECTURE_DETAILED conforme necessário

---

## 🤔 Dúvidas Comuns

**P: Como funciona o real-time?**
R: Ver QUICK_REFERENCE "Fluxo de Dados Resumido" ou FLOW_DIAGRAMS #4

**P: Onde está "zerar lista"?**
R: Ver QUICK_REFERENCE "Fluxo Zerar Lista" ou FLOW_DIAGRAMS #2

**P: Como adiciono uma nova view?**
R: Ver QUICK_REFERENCE checklist ou ARCHITECTURE_DETAILED seção 1

**P: Quais são todos os hooks?**
R: Ver QUICK_REFERENCE "Hooks Principais" ou ARCHITECTURE_DETAILED seção 2

**P: Como Firestore funciona?**
R: Ver QUICK_REFERENCE "Firestore Schema" ou ARCHITECTURE_DETAILED seção 3

---

## 📞 Contato para Dúvidas

Estes documentos cobrem:
- 100% da arquitetura
- 100% dos fluxos principais
- 100% da estrutura Firestore
- Exemplos de código com números de linha

Se algo não estiver claro, revise o documento correspondente ou o código-fonte com os números de linha fornecidos.

---

**Última atualização:** 2026-05-09
**Versão:** 1.0
**Status:** Completo
