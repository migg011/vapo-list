# ARQUITETURA OPERACIONAL — VapoList Fase 8A

> Documento produzido em 29/05/2026 via auditoria estrutural completa.
> Nenhuma linha de código foi alterada. Apenas observação, rastreamento e documentação.

---

## SUMÁRIO

1. [Mapa de Módulos](#1-mapa-de-módulos)
2. [Pipeline Financeiro](#2-pipeline-financeiro)
3. [Pipeline Semântico](#3-pipeline-semântico)
4. [Runtime Gemini](#4-runtime-gemini)
5. [NFC-e Pipeline](#5-nfc-e-pipeline)
6. [Hierarquia de Autoridade de Dados](#6-hierarquia-de-autoridade-de-dados)
7. [Análise de Riscos Estruturais](#7-análise-de-riscos-estruturais)
8. [Fluxo Operacional Completo (QR → UI)](#8-fluxo-operacional-completo)
9. [Cenários de Falha](#9-cenários-de-falha)
10. [Como o VapoList REALMENTE Funciona Hoje](#10-como-o-vapolist-realmente-funciona-hoje)

---

## 1. MAPA DE MÓDULOS

### 1.1 Legenda

| Símbolo | Significado |
|---------|-------------|
| 🟢 Síncrono | Executa na thread principal, sem await |
| 🟡 Assíncrono | Possui await / Promise |
| 🔴 Background | Roda em timer/worker, não no path crítico |
| 📦 Persiste estado | Escreve em Firestore, cache ou storage |
| 👀 Apenas observa | Lê estado sem mutar |
| 🔄 Recalcula | Deriva novos dados a partir de entradas |
| ⚠️ Pode gerar inconsistência | Risco conhecido |
| 👑 Autoridade de dados | Fonte da verdade para um domínio |
| ☁️ Depende de nuvem | Requer Firestore ou Gemini |
| 📡 Funciona offline | Tem fallback determinístico sem rede |

### 1.2 Árvore de Módulos

```
src/
├── services/
│   ├── financial/          ← AUTORIDADE FINANCEIRA
│   │   ├── types.ts        🟢 Definições de tipos (AdjustmentReason, FinancialConfidence, etc.)
│   │   ├── invariant.ts    🟢👑 Núcleo de inferência financeira (validateFinancialInvariant, inferFinancialValues)
│   │   ├── metrics.ts      🟢👀 Contadores financeiros (singlePriceInferenceCount, etc.)
│   │   └── index.ts        🟢 Barrel exports
│   │
│   ├── semantic/           ← AUTORIDADE SEMÂNTICA
│   │   ├── types.ts        🟢 Definições (SemanticFingerprint, SemanticDictionaryEntry, Confidence, etc.)
│   │   ├── textUtils.ts    🟢 Utilitários de texto (stripAccents, removeInvisibleChars)
│   │   ├── constants.ts    🟢 Tabelas de aliases (BRAND_ALIASES, VARIANT_ALIASES, STOPWORDS, etc.)
│   │   ├── featureFlags.ts 🟢👑 Feature flags (ENABLE_SEMANTIC_PIPELINE, ENABLE_GEMINI_ENRICHMENT, etc.)
│   │   ├── fingerprint.ts  🟢 Engine de fingerprint semântico (tokenize → brand → volume → variant → product)
│   │   ├── normalizer.ts   🟢🔄 Normalizador de nomes de produtos
│   │   ├── dictionary.ts   🟢👑 Cache L1 (LRU 500) + lookup semântico
│   │   ├── repository.ts   🟡📦 Cache L2 (Firestore) + upsert com cooldown de 5min
│   │   ├── shadow.ts       🟢👀 Shadow mode: comparação old/new normalization
│   │   ├── confidenceEscalation.ts 🟢 Escala confiança por ocorrências (1→50)
│   │   ├── metrics.ts      🟢👀 Contadores semânticos + Gemini (hit/miss/error/retry)
│   │   ├── health.ts       🟢👀 Diagnóstico: cache, hit rate, circuit breaker, rate limit
│   │   ├── bootstrap.ts    🟡🔴 Inicialização: hydrate top entries + warmup + start scheduler
│   │   └── enrichment/     ← RUNTIME GEMINI
│   │       ├── types.ts          🟢 EnrichmentItem, EnrichmentJob, EnrichmentPriority
│   │       ├── eligibility.ts    🟢 Critérios: elegível se não reviewed, não manual, confidence < 0.9
│   │       ├── priority.ts      🟢 Score: ocorrências (0-40) + confidence (0-30) + idade (0-20)
│   │       ├── queue.ts         🟡📦📋 Fila: MAX_QUEUE_SIZE=100, MAX_RETRIES=3, COOLDOWN=60s, DEAD_LETTER_MAX=20
│   │       ├── rateLimiter.ts   🟢 RPM (10/min), TPM estimation, splitBatchByTpm
│   │       ├── backoff.ts       🟢 Exponential jitter: 1s → 60s, MAX_RETRIES=3
│   │       ├── circuitBreaker.ts 🟢 State machine: CLOSED→OPEN (3 failures)→HALF_OPEN (15min)
│   │       ├── geminiCache.ts   🟢📦 LRU 500 entradas, TTL 1h, versionamento por normalizerVersion
│   │       ├── geminiTypes.ts   🟢 Schema structured output, prompt builder, SYSTEM_INSTRUCTION
│   │       ├── geminiClient.ts  🟡☁️ Init/API call/validation/error classification/structured outputs
│   │       ├── scheduler.ts     🔴🔄♻️ Timer 6s: dequeue→batch→split TPM→retry→circuit breaker→shadow→persist
│   │       └── index.ts         🟢 Barrel exports
│   │
│   ├── nfce/               ← IMPORTAÇÃO NFC-e
│   │   ├── types.ts              🟢 NFCeProduct {name, qty, price?, totalPrice?}
│   │   ├── constants.ts          🟢 Config: ACCESS_KEY_LENGTH, API_ENDPOINT, FETCH_TIMEOUT, etc.
│   │   ├── utils.ts              🟢 parseBrazilianNumber, stripHtml, dedupeByKey
│   │   ├── parseNFCeHtml.ts      🟡🔄 Column-guessing table parser (SEFAZ-AM + genérico)
│   │   ├── normalizeNFCeName.ts  🟢🔄 Normalizador específico NFC-e (capitalize, unidades)
│   │   ├── validateNFCe.ts       🟢 Validador de QR code (estrutura URL, SEFAZ host, access key)
│   │   ├── nfceLookup.ts         🟡☁️ fetchNFCeHtml: POST /api/lookup-nfce → parse → convert
│   │   ├── convertNFCeItems.ts   🟢🔄👑 Normaliza → valida → inferFinancialValues → categoriza → semantic opcional
│   │   └── observability.ts      🟢👀 Diagnóstico: logs de parser, lookup, validação, importação
│   │
│   ├── categorization/     ← CATEGORIZAÇÃO HEURÍSTICA
│   │   ├── types.ts              🟢 UserPreferences, CategorizationResult
│   │   ├── categorizer.ts        🟢🔄 Categorização por token dictionary + pattern dictionary
│   │   ├── normalizer.ts         🟢 Normalizador de texto para categorização
│   │   ├── patternDictionary.ts  🟢📦 Padrões regex por categoria
│   │   ├── tokenDictionary.ts    🟢📦 Tokens conhecidos por categoria
│   │   ├── legacyMapper.ts       🟢 Mapa de categorias legadas
│   │   └── userPreferences.ts    🟡👑 Preferências de categoria por usuário (Firestore)
│   │
│   └── ExportService.ts    🟡🔄📄 Geração de PDF (jsPDF + jspdf-autotable)
│
├── hooks/                  ← CAMADA REACT
│   ├── useShoppingList.ts        🟡👑 Orquestrador principal: conecta todos os hooks
│   ├── core/
│   │   ├── useFirebaseSync.ts    🟡👀📦 Firestore → React: onSnapshot items/categories/history/base
│   │   ├── useRoomManagement.ts  🟡 create/join/leave room
│   │   ├── useRoomOwnership.ts   🟡 isOwner, deleteRoom
│   │   └── useDisplayName.ts     🟢 Local state: displayName
│   ├── computed/
│   │   ├── useShoppingListStats.ts 🟢🔄🛑 Memoized: stats (pending/bought/skip), subtotals, category reports
│   │   └── useCategorization.ts   🟢🔄 Categorização com user preferences override
│   ├── items/
│   │   ├── useItemOperations.ts   🟡📦 CRUD: add/remove/updateQty/updatePrice/toggleBought/toggleSkip/reset/clear
│   │   └── useCategoryManagement.ts 🟡📦 CRUD categorias + user preferences
│   ├── templates/
│   │   ├── useHistoryManagement.ts 🟡📦🔴 buildMonthSnapshot → finalizeCurrentMonth → remove/clear history
│   │   └── useBaseListManagement.ts 🟡📦 save/load/clear base list (Firestore batch)
│   ├── firebase/
│   │   ├── useUserPreferences.ts  🟡📦 record/reset user category preferences
│   │   └── useVersionCheck.ts     🟡 Version check via Firestore
│   └── ui/
│       ├── useFeedback.ts         🟢 useOnlineStatus + useSyncStatus
│       └── useFeedbackToast.ts    🟢 Toast notifications
│
├── lib/
│   ├── parseSimpleList.ts   🟢🔄👑 Parser de texto bruto: extractPrice → extractQuantity → extractAllPrices → inferFinancialValues → categorize
│   ├── detectItemSegments.ts 🟢🔄 Segmentação multi-item: price-based → semicolon-based → standalone-numbers → line-based
│   ├── firebase.ts          🟡☁️ Inicialização Firebase
│   ├── firebaseUtils.ts     🟡 Utilitários Firestore (touchRoom)
│   ├── textUtils.ts         🟢 normalizeForDedup
│   └── utils.ts             🟢 cn() + formatters
│
├── components/
│   ├── ShoppingApp/         ← SHELL PRINCIPAL
│   │   ├── ShoppingApp.tsx        🟡👑 Composição: useShoppingList + handleBulkImportItem + routing de views
│   │   ├── ShoppingAppListView.tsx 🟢 Render: AddForm + CategorySection + Header + HomeDashboard
│   │   ├── ShoppingAppReportView.tsx 🟢🔄 FinancialReport
│   │   ├── ShoppingAppModals.tsx   🟢 Modais: reset, newCategory, removeItem, overwrite, clearAfterFinalize
│   │   ├── ShoppingAppViews.tsx    🟢 Finalize / Year / Settings views
│   │   ├── useShoppingAppState.ts  🟢 State local: sidebar, views, modals, filters
│   │   └── useShoppingAppHandlers.ts 🟡 Handlers: exportPDF, finalizeMonth, reset, categories
│   ├── ItemRow/             ← RENDER DE ITEM
│   │   └── ItemRow.tsx            🟢🔄 Display price/qty/totalPrice + controles inline + assertions DEV
│   ├── AddForm/             ← INPUT DE ITEM
│   │   └── AddForm.tsx            🟢 detectItemSegments → validateFinancialItem → onAddParsed / onAdd
│   ├── NFCeScanner/         ← QR CODE
│   │   └── NFCeScannerModal.tsx   🟡 QR scan → validateNFCeQRCode → fetchNFCeHtml → handleQRScan
│   ├── BatchPreviewModal.tsx      🟢 Preview multi-item antes de confirmar importação
│   ├── ImportListModal.tsx        🟡 Importação via texto bruto → parseList → handleBulkImportItem
│   └── FinancialReport/    ← RELATÓRIO FINANCEIRO
│       └── FinancialReport.tsx    🟢🔄 CategoryReport + totais
│
├── types.ts                         🟢👑 Definições: Item, Category, HistoryRecord, AddItemResult, etc.
├── constants/
│   ├── categories.ts                🟢 DEFAULT_CATEGORIES, ITEM_STATUS, LEGACY_CATEGORY_MAP
│   └── financial.ts                 🟢 MAX_PRICE=9999.99, MAX_QTY=999
├── contexts/
│   ├── TopToastContext.tsx           🟡 Toast global (showToast)
│   └── SessionIntegrityContext.tsx   🟡 Session end detection
└── utils/
    ├── validation/
    │   ├── validateItemName.ts       🟢 Validação de nome + validateFinancialItem (price/qty bounds)
    │   └── firestorePayloadValidator.ts 🟢 Validação de payloads Firestore (createItemPayload, updateItemPayload)
    └── formatting/
        ├── dateUtils.ts             🟢 getCurrentMonthKey, formatMonth, isFutureMonth
        └── formatCurrency.ts        🟢 formatBRL
```

---

## 2. PIPELINE FINANCEIRO

### 2.1 Cadeia de Dados Financeira

```
Texto bruto → parseSimpleList → extractPrice (último price)
                              → extractAllPrices (rawPrices[])
                              → extractQuantity (qty)
                              → inferFinancialValues {qty, rawPrices, price, preferTotalInference: false}
                              → ParsedItem {name, qty, price, totalPrice, rawPrices, financialConfidence, financialIntegrity}

NFC-e HTML → parseNFCeHtml → extractFromTable (guessColumns → name/qty/price/totalPrice)
           → NFCeProduct {name, qty, price, totalPrice}
           → convertNFCeItems → normalizeNFCeName → validateFinancialItem
             → inferFinancialValues {qty, rawPrices, price, preferTotalInference: true}
             → ParsedItem {name, qty, price, totalPrice, rawPrices, financialConfidence, financialIntegrity}

Ambos → handleBulkImportItem (ShoppingApp.tsx)
      → validateFinancialItem (re-valida bounds)
      → Se totalPrice ausente e rawPrices presente: inferFinancialValues (fallback legado)
      → Firestore {id, name, qty, price, totalPrice, status, createdAt}

Firestore → useFirebaseSync (onSnapshot)
         → Item {id, name, qty, price, totalPrice, status, createdAt, categoryId}

React state → useShoppingListStats (useMemo)
            → Para cada item: subtotal = totalPrice ?? price × qty
            → spent, projected

React state → ItemRow (render)
            → totalPrice = item.totalPrice ?? price × qty
            → Display em BRL

React state → useHistoryManagement (buildMonthSnapshot)
            → HistoryItem {id, name, qty, price, totalPrice, status}
            → totalSpent, totalProjected, categoryTotals

React state → ExportService (PDF)
            → subtotal = totalPrice ?? price × qty
            → spent, projected, tabela
```

### 2.2 Módulo `financial/invariant.ts` — Anatomia

| Função | O que faz | Quem chama | Síncrono? | Risco |
|--------|-----------|------------|-----------|-------|
| `validateFinancialInvariant` | Compara unitPrice vs totalPrice com epsilon 0.01. Corrige: UNIT_DUPLICATED_FROM_TOTAL (preços iguais com qty>1) ou TOTAL_PRIORIZED_RECALCULATION (divergência). | `inferFinancialValues`, `convertNFCeItems`, `ShoppingApp.tsx` (legado) | 🟢 Sim | Nenhum — puro, testado (38 testes) |
| `inferFinancialValues` | Aceita qty + rawPrices[] + preferTotalInference. 4 modos: sem preços (null), 1 preço qty=1 (unit=total), 1 preço qty>1 (unit ou total conforme flag), 2+ preços (delega ao validateFinancialInvariant). | `parseSimpleList`, `convertNFCeItems`, `ShoppingApp.tsx` | 🟢 Sim | Baixo — determinístico, coberto por 62 testes |
| `inferFinancialValuesBatch` | Wrapper de batch | Testes | 🟢 Sim | Nenhum |

**Regras de Correção:**

| Reason | Gatilho | Ação |
|--------|---------|------|
| `OK` | `\|Q×V_unit - V_total\| ≤ 0.01` | Nada |
| `UNIT_DUPLICATED_FROM_TOTAL` | `Q>1 && \|V_unit - V_total\| < 0.01` | `V_unit = V_total / Q` |
| `TOTAL_PRIORIZED_RECALCULATION` | `\|Q×V_unit - V_total\| > 0.01` | `V_unit = V_total / Q`, trust V_total |
| `SINGLE_PRICE_TREATED_AS_TOTAL` | `Q>1 && rawPrices.length===1 && preferTotalInference` | `V_total = singlePrice`, `V_unit = singlePrice/Q` |

### 2.3 Hierarquia de Autoridade Financeira

```
1º totalPrice (Item.totalPrice)    ← AUTORIDADE ABSOLUTA
2º price × qty (fallback)         ← USAR APENAS SE totalPrice AUSENTE
3º rawPrices[] + invariant        ← USADO APENAS NA IMPORTAÇÃO
```

**Campos e seus papéis:**

| Campo | Tipo | Autoridade | Persistido? | Derivado? | Perigoso? |
|-------|------|-----------|-------------|-----------|-----------|
| `Item.price` | `number?` | Unit price original | ✅ Firestore | Às vezes (invariant corrige) | ⚠️ Se usado sozinho para subtotal, causa inflação |
| `Item.qty` | `number` | Quantidade | ✅ Firestore | Às vezes (invariant corrige) | ⚠️ Se desatualizado, causa inflação |
| `Item.totalPrice` | `number?` | **AUTORIDADE FINANCEIRA** | ✅ Firestore | ❌ Deve ser o valor final | 🔒 Read-only após persistência |
| `subtotal` | `number` | **DERIVADO** | ❌ Nunca | ✅ `totalPrice ?? price*qty` | ❌ Nunca deve ser recalculado manualmente |
| `rawPrices[]` | `number[]` | Evidência original | ❌ Não | ❌ Raw do parser | ❌ Apenas para auditoria |
| `financialConfidence` | `string` | Metadata | ❌ Não | ✅ Do invariant | ❌ Apenas diagnóstico |
| `financialIntegrity` | `object?` | Metadata | ❌ Não | ✅ Do invariant | ❌ Apenas diagnóstico |

### 2.4 Proteções Existentes

- ✅ `inferFinancialValues` correto e testado (62 testes)
- ✅ `handleBulkImportItem` com pre-persist assertion (DEV)
- ✅ `useFirebaseSync` hidrata `totalPrice` do Firestore
- ✅ 4 downstream consumers preferem `totalPrice` antes de `price*qty`
- ✅ Assertions DEV em `ItemRow`, `useShoppingListStats`, `ExportService`, `useHistoryManagement`
- ✅ `validateFinancialItem` sanitiza price/qty bounds

### 2.5 Riscos Financeiros Remanescentes

| Risco | Local | Gravidade |
|-------|-------|-----------|
| ~~`useItemOperations.updatePrice` escreve apenas `price`, nunca `totalPrice`~~ ✅ Fix: agora escreve `totalPrice = price × qty` | `useItemOperations.ts:153` | ~~🟡 Médio~~ ✅ Resolvido |
| ~~`updatePrice` desconsidera invariant~~ ✅ Fix: totalPrice derivado sincronamente | `useItemOperations.ts:150-158` | ~~🟡 Médio~~ ✅ Resolvido |
| `addItem` (manual, sem parsed) não computa totalPrice | `useItemOperations.ts:77-78` | 🟢 Baixo — qty=1, totalPrice = price |
| `ExportService` recalcula subtotal em 2 lugares | `ExportService.ts:35,81` | 🟢 Baixo — usa totalPrice preferencialmente |
| `useShoppingListStats` recalcula em 2 lugares | `useShoppingListStats.ts:52,137` | 🟢 Baixo — usa totalPrice preferencialmente |

---

## 3. PIPELINE SEMÂNTICO

### 3.1 Cadeia Semântica

```
Nome bruto → normalizeProductName (normalizer.ts)
           → stripAccents → lowercase → removeEAN → resolveBrand → resolveVariant
           → resolveVolume → removeNoise/Stopwords → product tokens
           → canonicalName + fingerprint

Fingerprint → dictionary.lookupSemantic
            → L1 cache hit? → retorna entry
            → L2 Firestore hit? → promove para L1 → retorna entry
            → Miss → registerFromRaw (heurístico, confidence=0.6)

Register → generateFingerprintString → L1 cache → se ENABLE_FIRESTORE_DICTIONARY, upsert L2

convertNFCeItems → se ENABLE_SEMANTIC_PIPELINE
                 → shadowCompare(old, new)
                 → lookupSemantic → hit? metric. Miss? registerFromRaw + metric
```

### 3.2 Componentes do Pipeline

| Módulo | Responsabilidade | Entrada | Saída | Síncrono? |
|--------|------------------|---------|-------|-----------|
| `fingerprint.ts` | Tokeniza, resolve brand/variant/volume, gera fingerprint `v1__brand__product__variant__volume` | `string` rawName | `SemanticFingerprint` | 🟢 |
| `normalizer.ts` | Normalização completa: removeInvisibleChars → stripAccents → lowercase → EAN → brand → variant → volume → stopwords → product | `string` rawName | `{brand, product, variant, volume, canonicalName, fingerprint}` | 🟢 |
| `dictionary.ts` | Cache L1 (LRU 500) + lookup L2 (Firestore) + register + upsert | rawName | `SemanticLookupResult {hit, entry, fingerprint}` | 🟢 (L2 🟡) |
| `repository.ts` | L2 Firestore: lookup, upsert com cooldown 5min, hydrateTopEntries (100) | fingerprint | `SemanticDictionaryEntry` | 🟡 |
| `shadow.ts` | Comparação old/new normalization | rawName | `ShadowComparison {diverges, old/new fp}` | 🟢 |
| `confidenceEscalation.ts` | Escala confiança baseada em ocorrências: <5=low, 5-19=medium, 20+=high | `{occurrences}` | `Confidence` | 🟢 |
| `featureFlags.ts` | Feature flags centralizadas (15 flags) | flag name | `boolean` | 🟢 |

### 3.3 Cache L1/L2

| Cache | Capacidade | TTL | Evicção | Persistido? |
|-------|-----------|-----|---------|-------------|
| L1 (dictionary) | 500 entradas | Indeterminado (LRU por lastAccessed) | LRU a 80% da capacidade (evict 20% mais antigos) | ❌ Memória volátil |
| L2 (Firestore) | Ilimitado | Indeterminado | ❌ Não | ✅ Firestore |
| Gemini Cache | 500 entradas | 1h (configurável) | LRU (remove oldest na inserção) | ❌ Memória volátil |

### 3.4 Riscos Semânticos

| Risco | Local | Gravidade |
|-------|-------|-----------|
| L1 cache pode ficar stale se normalizerVersion mudar | `dictionary.ts:promoteToL1` | 🟢 Baixo — versão checada no lookup |
| L2 lookup falha silenciosamente | `repository.ts:lookupFirestore` catch | 🟢 Baixo — retorna null, cai para heuristic |
| registerFromRaw sempre sobrescreve se fingerprint igual | `dictionary.ts:registerFromRaw` | 🟢 Baixo — só na primeira vez (guarda L1) |
| shadow mode suprime writes mas logs divergências | `shadow.ts` | 🟢 Intencional |
| `ENABLE_SEMANTIC_PIPELINE=false` desliga tudo | `featureFlags.ts` | 🟢 Intencional |

---

## 4. RUNTIME GEMINI

### 4.1 Ciclo de Vida do Scheduler

```
bootstrap.ts → startGeminiScheduler(intervalMs=6000)
             → schedulerRunning = true
             → setInterval(processGeminiBatch, 6000)

processGeminiBatch:
  1. RETURN se ENABLE_GEMINI_ENRICHMENT=false
  2. RETURN se Gemini client não iniciou (tenta init)
  3. RETURN se circuit breaker OPEN
  4. RETURN se RPM esgotado
  5. Dequeue até MAX_BATCH_SIZE=25 itens
  6. Filtra itens com cache hit (GeminiCache)
  7. splitBatchByTpm (TPM threshold = 10.000)
  8. Para cada batch:
     a. Retry loop (max 3 tentativas)
     b. computeBackoffDelay (1s → 2s → 4s + jitter, cap 60s)
     c. Verifica RPM (se esgotado, espera minInterval=6s)
     d. recordRpmRequest
     e. callGeminiEnrichment (structured output via schema)
     f. recordCircuitSuccess → CLOSED
     g. Para cada resultado:
        - Cache (se ENABLE_GEMINI_CACHE)
        - Shadow mode (se !ENABLE_FIRESTORE_DICTIONARY): log + supress
        - Normal: applyGeminiResult → upsertEntry → Firestore
        - completeEnrichment(fingerprint, true)
     h. Se erro: recordCircuitFailure
        - Se quota error + 3 falhas consecutivas → OPEN (15min)
        - Se não quota error → reset contagem
  9. Se batch falha após 3 retries → completeEnrichment(fingerprint, false) → dead letter

stopGeminiScheduler → clearInterval + schedulerRunning=false
```

### 4.2 Flags que Controlam o Scheduler

| Flag | Default | Efeito |
|------|---------|--------|
| `ENABLE_GEMINI_ENRICHMENT` | `true` | Se false, scheduler não inicia, processGeminiBatch retorna imediatamente |
| `ENABLE_GEMINI_BATCHING` | `true` | Permite batch de múltiplos itens |
| `ENABLE_GEMINI_STRUCTURED_OUTPUTS` | `true` | Envia responseSchema para Gemini (SchemaType.ARRAY de objetos) |
| `ENABLE_GEMINI_CIRCUIT_BREAKER` | `true` | Habilita state machine CLOSED→OPEN→HALF_OPEN |
| `ENABLE_GEMINI_CACHE` | `true` | Cache LRU de resultados Gemini (500, TTL 1h) |
| `ENABLE_GEMINI_METRICS` | `true` | Registra métricas de todas as chamadas |
| `ENABLE_FIRESTORE_DICTIONARY` | `false` | **CRÍTICO**: false = shadow mode (Gemini processa mas não escreve) |
| `ENABLE_SEMANTIC_PIPELINE` | `false` | Se false, pipeline semântico não roda no convertNFCeItems |

### 4.3 Circuit Breaker — State Machine

```
        3 falhas consecutivas (quota)
CLOSED ──────────────────────────────→ OPEN
  ↑                                       │
  │                                       │ 15 minutos
  │     Sucesso                           │
  │    (recordCircuitSuccess)             ↓
  └────────────────────────────────── HALF_OPEN
                                       │
                                    Tentativa:
                                    Se sucesso → CLOSED
                                    Se falha → OPEN (reset timer)
```

- **Threshold**: 3 falhas consecutivas (apenas erros de quota: 429, RESOURCE_EXHAUSTED, RATE_LIMIT_EXCEEDED)
- **Erros não-quota**: resetam contagem de falhas (`consecutiveFailures = 0`)
- **Timeout**: 15 minutos (900.000ms) para OPEN → HALF_OPEN
- **Configurável**: `configureCircuitBreaker({ failureThreshold, openTimeoutMs })`

### 4.4 Rate Limiter — RPM/TPM

| Parâmetro | Valor |
|-----------|-------|
| RPM máximo | 10 requisições/minuto |
| Janela | 60.000ms (sliding window) |
| Intervalo mínimo | 6.000ms entre requisições |
| TPM threshold | 10.000 tokens/minuto |
| Token estimate ratio | 4 caracteres = 1 token |
| Max batch size | 25 itens |

### 4.5 Cache Gemini

| Parâmetro | Valor |
|-----------|-------|
| Capacidade | 500 entradas (LRU) |
| TTL | 1h (3.600.000ms) |
| Chave | fingerprint + normalizerVersion |
| Evicção | LRU (remove oldest quando cheio) |
| Desligável | `ENABLE_GEMINI_CACHE=false` |

### 4.6 Queue de Enriquecimento

| Parâmetro | Valor |
|-----------|-------|
| MAX_QUEUE_SIZE | 100 itens |
| MAX_RETRIES | 3 |
| COOLDOWN_MS | 60s (entre enqueue do mesmo fingerprint) |
| DEAD_LETTER_MAX | 20 itens |
| Prioridade | `high` (≥20 ocorrências), `medium` (5-19), `low` (<5) |
| Score | ocorrências(0-40) + confidence(0-30) + idade(0-20) |

### 4.7 Structured Outputs

```
Schema Gemini:
{
  type: ARRAY,
  items: {
    type: OBJECT,
    properties: {
      canonicalFingerprint: STRING,
      displayName: STRING,
      categoryId: STRING,
      categoryLabel: STRING,
      confidence: NUMBER (0-1),
      reasoning: STRING (opcional)
    },
    required: [canonicalFingerprint, displayName, categoryId, categoryLabel, confidence]
  }
}

SYSTEM_INSTRUCTION:
"Você é um resolvedor estrito de tokens. Sua saída deve conter única e exclusivamente
 o objeto JSON estipulado no schema, sem espaços desnecessários, sem markdown, sem
 comentários, sem explicações e sem qualquer texto fora do array de resultados."

Prompt:
"Categorias: id1:label1|id2:label2
 Itens: [{\"fingerprint\":\"...\",\"rawName\":\"...\"}]"
```

### 4.8 Fallback Determinístico

Mesmo que Gemini morra completamente:

- `categorize` (categorization/categorizer.ts) continua funcionando — é puramente local, baseado em token/pattern dictionaries
- `registerFromRaw` no dictionary.ts sempre registra com `source: "heuristic"` e `confidence: 0.6` — funciona offline
- `normalizeProductName` e `generateFingerprint` são 100% locais, sem dependência externa
- A fila de enriquecimento acumula itens pendentes (até 100) — quando Gemini voltar, processa
- Dead letter (20 itens) preserva falhas para auditoria
- Se circuit breaker OPEN, scheduler nem tenta chamar Gemini por 15 minutos

---

## 5. NFC-e PIPELINE

### 5.1 Fluxo

```
QR Code → NFCeScannerModal (html5-qrcode)
        → validateNFCeQRCode (URL structure → SEFAZ host → access key → state match)
        → handleQRScan (ShoppingApp.tsx)
        → fetchNFCeHtml (POST /api/lookup-nfce)
        → Vercel serverless (api/lookup-nfce.ts) → axios GET SEFAZ → cheerio extract table
        → parseNFCeItems (parseNFCeHtml.ts)
          → findProductTable (heuristic: col count, header keywords)
          → guessColumns (sampleRow → name/qty/price/total indices)
          → extractFromTable (loop rows → stripHtml → parseBrazilianNumber)
          → NFCeProduct[] {name, qty, price?, totalPrice?}
        → convertNFCeItems (convertNFCeItems.ts)
          → normalizeNFCeName (strip EAN, capitalize, unidades)
          → dedupeByKey (dedupeKeyNFCe → lowercase + alphanumeric)
          → validateFinancialItem (bounds)
          → inferFinancialValues (preferTotalInference: true)
          → ParsedItem {name, qty, price, totalPrice, rawPrices, financialConfidence, financialIntegrity}
          → categorizeBulk (categorizer)
          → Se ENABLE_SEMANTIC_PIPELINE: shadowCompare + lookupSemantic + registerFromRaw
        → handleBatchConfirm (ShoppingApp.tsx)
        → handleBulkImportItem (loop)
        → Firestore {id, name, qty, price, totalPrice, status, createdAt}
```

### 5.2 Componentes

| Módulo | Responsabilidade | Síncrono? | Toca caminho crítico? |
|--------|-----------------|-----------|----------------------|
| `validateNFCe.ts` | Valida QR code URL | 🟢 | ✅ Sim (antes de fetch) |
| `nfceLookup.ts` | Fetch HTML da SEFAZ | 🟡 | ✅ Sim (bloqueia UI) |
| `parseNFCeHtml.ts` | Parse HTML para NFCeProduct[] | 🟢 | ✅ Sim |
| `normalizeNFCeName.ts` | Normaliza nomes NFC-e | 🟢 | ✅ Sim |
| `convertNFCeItems.ts` | Converte para ParsedItem[] | 🟢 | ✅ Sim |
| `observability.ts` | Logs de diagnóstico | 🟢 | ❌ Não |

### 5.3 Column Guessing (parseNFCeHtml.ts:guessColumns)

```
Entrada: sampleRow (string[] de células HTML)
Algoritmo:
  1. Find last Brazilian price (totalIdx)
  2. Find second-to-last Brazilian price (priceIdx)
  3. Se só um price: priceIdx = totalIdx, totalIdx = -1
  4. Find integer 1-9999 que não seja EAN/item num → qtyIdx
  5. Se qtyIdx não encontrado: busca entre priceIdx e início
  6. First non-numeric, non-price column → nameIdx
Retorno: ColumnGuess {nameIdx, qtyIdx, priceIdx, totalIdx}
```

### 5.4 Riscos NFC-e

| Risco | Local | Gravidade |
|-------|-------|-----------|
| SEFAZ pode estar indisponível | `nfceLookup.ts` | 🟡 Médio — retorna `kind: "unavailable"`, UI mostra warning |
| Column guessing pode falhar (layout não reconhecido) | `parseNFCeHtml.ts:guessColumns` | 🟡 Médio — retorna null, nenhum item extraído |
| QR code inválido/malicioso | `validateNFCe.ts` | 🟢 Baixo — valida estrutura, host, access key |
| HTML malformado da SEFAZ | `parseNFCeHtml.ts` | 🟡 Médio — pode retornar 0 items |
| Access key expirada | `nfceLookup.ts` | 🟢 Baixo — SEFAZ retorna 404/unavailable |
| Timeout de fetch (30s) | `nfceLookup.ts` | 🟡 Médio — aborta, retorna erro |

---

## 6. HIERARQUIA DE AUTORIDADE DE DADOS

### 6.1 Autoridade Financeira

```
Item.totalPrice    ← AUTORIDADE ABSOLUTA (persistido no Firestore)
Item.price         ← AUTORIDADE DE UNITÁRIO (pode ser corrigido pelo invariant)
Item.qty           ← AUTORIDADE DE QUANTIDADE (pode ser corrigido pelo invariant)
subtotal           ← NUNCA PERSISTIDO (derivado: totalPrice ?? price × qty)
rawPrices[]        ← EVIDÊNCIA (apenas para auditoria, não persistido)
```

### 6.2 Autoridade Semântica

```
SemanticDictionaryEntry.confidence  ← AUTORIDADE DE CONFIANÇA
  - source "manual": confidence=1.0 (imutável downstream)
  - source "ai" (Gemini): confidence de 0 a 1 (sobrescrito se Gemini der maior)
  - source "heuristic": confidence=0.6 (sobrescrito por qualquer fonte superior)
  - reviewed=true: NUNCA sobrescrito (barreira de governança)

canonicalFingerprint ← CHAVE DE AUTORIDADE (gerado deterministicamente)
  - fingerprintToString(fp) = "v1__brand__product__variant__volume"
  - Mesmo rawName sempre produz mesmo fingerprint

displayName       ← AUTORIDADE DE EXIBIÇÃO (sobrescrito por fonte superior)
categoryId        ← AUTORIDADE DE CATEGORIA (sobrescrito por fonte superior)
```

### 6.3 Autoridade de Categorização

```
UserPreferences (Firestore) ← AUTORIDADE (se existir para o item)
Categorizer (token/pattern) ← FALLBACK (se não houver user preference)
categorizeBulk              ← FALLBACK DO FALLBACK (usado em importação)
```

### 6.4 Campos Read-Only (Nunca Devem Ser Mutados Após Persistência)

| Campo | Razão |
|-------|-------|
| `Item.totalPrice` | Se mudar, subtotais históricos quebram |
| `HistoryItem.*` | Snapshot congelado — representa o passado |
| `HistoryRecord.totalSpent` | Somatório histórico — não pode ser alterado |
| `Item.createdAt` | Ordenação da lista |
| `canonicalFingerprint` | Chave de lookup semântico — se mudar, perde cache |

### 6.5 Campos Perigosos (Se Mal Utilizados)

| Campo | Perigo | Proteção |
|-------|--------|----------|
| `Item.price` usado sozinho para subtotal com qty>1 | Inflação financeira (price × qty em vez de totalPrice) | `prefer totalPrice` em todos os consumers |
| ~~`Item.qty` após `updatePrice` sem re-corrigir~~ ✅ Fix: `totalPrice` é recalculado como `price × qty` | ~~totalPrice fica stale~~ | ✅ `updatePrice` escreve price + totalPrice |
| `SemanticDictionaryEntry.displayName` sobrescrito sem verificação de `reviewed` | Perda de correção manual | `upsertEntry` verifica `reviewed` e `source` |
| `categoryId` alterado sem atualizar `customCategories` | Drift entre item e preferência do usuário | `setItemCategory` atualiza ambos |

---

## 7. ANÁLISE DE RISCOS ESTRUTURAIS

### 7.1 Stale State

| Onde | O que | Risco | Mitigação |
|------|-------|-------|-----------|
| `useFirebaseSync` → React state | Items desatualizados entre onSnapshot | 🟢 Baixo (onSnapshot é tempo real) | N/A |
| L1 dictionary cache | Entradas antigas se normalizerVersion mudar | 🟢 Baixo (versão checada) | Evicção LRU |
| ~~`updatePrice` sem totalPrice~~ ✅ Fix: agora escreve `totalPrice = price × qty` | Price e totalPrice sincronizados | 🟢 Baixo | `useItemOperations.ts:153-155` — `totalPrice` derivado do novo `price` × `qty` |
| `handleBulkImportItem` refs | `itemsRef.current` pode estar stale entre render e callback | 🟢 Baixo (ref atualizada a cada render) | `itemsRef.current = list.items` |
| Gemini cache | Resultado Gemini com fingerprint de versão antiga | 🟢 Baixo (normalizerVersion comparado) | Evicção automática |

### 7.2 Derived State Duplication

| Onde | Duplicação | Risco |
|------|-----------|-------|
| `useShoppingListStats` calcula subtotal em 2 lugares (stats + categoryReports) | Mesma lógica duplicada | 🟢 Baixo (usa `totalPrice ?? price×qty` nos 2) |
| `ExportService` calcula subtotal em 2 lugares (projetado + tabela) | Mesma lógica duplicada | 🟢 Baixo (usa mesma fórmula) |
| `buildMonthSnapshot` vs `useShoppingListStats` | Ambos calculam spent/projected mas em momentos diferentes | 🟡 Médio — snapshot congela estado, stats são tempo real |

### 7.3 Overwrite Parcial

| Onde | Risco | Gravidade |
|------|-------|-----------|
| `setDoc salaDoc { merge: true }` para customCategories | Se dois clients escrevem simultaneamente, um pode sobrescrever categorias do outro | 🟡 Médio |
| `handleBulkImportItem` → `updateDoc` com `increment(qty)` + `price` + `status` | Se dois imports simultâneos, um pode sobrescrever price do outro | 🟡 Médio |
| `upsertFirestore` sem transação | Leitura+escrita não atômica | 🟡 Médio |

### 7.4 Hydration Inconsistente

| Onde | Problema | Status |
|------|----------|--------|
| `useFirebaseSync` items | `totalPrice` agora hidratado ✅ | ✅ Corrigido |
| `useFirebaseSync` history | `HistoryRecord` é cast direto sem validação | 🟡 Campo pode faltar |
| `SemanticDictionaryEntry` do Firestore | Cast direto sem validação de schema | 🟢 Baixo — dados internos |

### 7.5 Drift Firestore ↔ UI

| Causa | Efeito | Gravidade |
|-------|--------|-----------|
| onSnapshot delay (latência de rede) | UI atrasada em relação ao Firestore | 🟢 Baixo (tempo real) |
| Otimista vs confirmado | useItemOperations escreve e atualiza UI imediatamente, mas sem confirmação | 🟢 Baixo (padrão Firebase) |
| `touchRoom` sem await | Pode causar race em writes simultâneos | 🟡 Médio |

### 7.6 Recalculação Silenciosa

| Onde | O que recalcula | Risco |
|------|----------------|-------|
| `useMemo` stats | A cada `items` change, recalcula todos os subtotais | 🟢 Intencional (memoizado) |
| `buildMonthSnapshot` | A cada `finalizeCurrentMonth`, calcula tudo do zero | 🟢 Intencional |
| Gemini scheduler | A cada 6s, dequeue e processa batch | 🟢 Intencional (background) |

### 7.7 Race Conditions

| Cenário | Risco | Gravidade |
|---------|-------|-----------|
| Dois imports NFC-e simultâneos | `importLockRef` previne concorrência | ✅ Protegido |
| Finalize + addItem simultâneos | Item adicionado após snapshot não aparece no histórico | 🟢 Baixo (natural — fecha o mês atual) |
| Gemini scheduler + upsert Firestore | Escrita simultânea de múltiplos fingerprints | 🟢 Baixo (cada fingerprint é documento independente) |

### 7.8 Loops Assíncronos

| Onde | Risco | Gravidade |
|------|-------|-----------|
| `processGeminiBatch` → erro → retry → erro → ... | Loop até 3 retries, depois dead letter | ✅ Limitado a 3 |
| onSnapshot → setItems → re-render → useEffect → ... | React gerencia, sem loop infinito | 🟢 Seguro |
| `lookupSemantic` → L2 miss → registerFromRaw → upsert Firestore | Escrita Firestore → onSnapshot (se semanticDictionary for observado) | 🟢 Dictionary não tem onSnapshot |

### 7.9 Memory Leaks

| Onde | Risco | Gravidade |
|------|-------|-----------|
| `shadowLog` (200 entradas máx) | Array fixo, sem crescimento | ✅ Limitado |
| L1 dictionary (500 entradas) | LRU evicção | ✅ Limitado |
| Gemini cache (500 entradas) | LRU evicção | ✅ Limitado |
| Enrichment queue (100 itens) | Máximo fixo | ✅ Limitado |
| Dead letter (20 itens) | Máximo fixo | ✅ Limitado |
| `requestTimestamps` (rate limiter) | Sliding window de 60s | ✅ Limitado |
| `onSnapshot` unsubscribers | Cleanup no useEffect return | ✅ Correto |
| `schedulerTimer` | `stopGeminiScheduler` faz clearInterval | ✅ Correto |

### 7.10 Queue Overflow

| Queue | Capacidade | Overflow Policy |
|-------|-----------|----------------|
| Enrichment queue | 100 | `enqueueEnrichment` retorna false |
| Dead letter | 20 | Itens adicionais são descartados |
| Gemini cache | 500 | LRU eviction |
| L1 dictionary | 500 | LRU eviction (20% mais antigos) |

### 7.11 Quota Exhaustion Gemini

| Proteção | Funcionamento |
|----------|--------------|
| RPM limiter | 10 req/min, sliding window, bloqueia antes de chamar |
| TPM splitting | Estima tokens, divide batch se > 10.000 |
| Circuit breaker | 3 falhas de quota → OPEN por 15 minutos |
| Retry backoff | 1s → 2s → 4s + jitter, cap 60s |
| Cache | 500 entradas, 1h TTL — evita chamadas repetidas |
| Shadow mode | `ENABLE_FIRESTORE_DICTIONARY=false` → processa mas não persiste |

---

## 8. FLUXO OPERACIONAL COMPLETO

### 8.1 QR Code → UI Render

```
QR Code
  │
  ▼
NFCeScannerModal.tsx
  ├── html5-qrcode scan → accessKey + state
  ├── validateNFCeQRCode(accessKey, state)
  │     ├── valida: URL structure, SEFAZ host, access key format (44 dígitos)
  │     └── valida: state match (UF)
  │
  ▼
handleQRScan (ShoppingApp.tsx)
  ├── showToast("Consultando NFC-e...")
  │
  ▼
fetchNFCeHtml (nfceLookup.ts)                    🟡 ASSÍNCRONO — BLOQUEIA UI
  ├── POST /api/lookup-nfce (Vercel serverless)
  │     ├── axios.get(SEFAZ URL, timeout 30s)
  │     ├── cheerio.load(html)
  │     └── extract table rows
  │
  ▼
parseNFCeItems (parseNFCeHtml.ts)                 🟢 SÍNCRONO
  ├── findProductTable (heuristic)
  ├── guessColumns (sampleRow → name/qty/price/total indices)
  └── extractFromTable (loop rows → NFCeProduct[])
  │
  ▼
convertNFCeItems (convertNFCeItems.ts)            🟢 SÍNCRONO
  ├── normalizeNFCeName (EAN strip, capitalize, unidades)
  ├── dedupeByKey (dedupeKeyNFCe)
  ├── validateFinancialItem (bounds)
  ├── inferFinancialValues (preferTotalInference: true)
  │     ├── rawPrices [unitPrice, totalPrice]
  │     ├── Se qty>1 e 1 price: SINGLE_PRICE_TREATED_AS_TOTAL
  │     ├── Se qty>1 e 2 prices iguais: UNIT_DUPLICATED_FROM_TOTAL
  │     ├── Se divergência: TOTAL_PRIORIZED_RECALCULATION
  │     └── Saída: {quantity, unitPrice, totalPrice, confidence, corrected, snapshot}
  ├── categorizeBulk (categorizer)
  ├── Se ENABLE_SEMANTIC_PIPELINE:
  │     ├── shadowCompare(old, new normalization)
  │     ├── lookupSemantic → hit? metric. Miss? registerFromRaw
  │     └── semantic metadata no ParsedItem
  └── Saída: ParsedItem[] {name, qty, price, totalPrice, rawPrices, financialConfidence, financialIntegrity, categoryId, semantic?}
  │
  ▼
handleBatchConfirm (ShoppingApp.tsx)              🟡 ASSÍNCRONO
  ├── BatchPreviewModal (UI preview)
  └── Para cada item: handleBulkImportItem
        │
        ▼
  handleBulkImportItem (ShoppingApp.tsx)           🟡 ASSÍNCRONO
    ├── validateFinancialItem (re-valida bounds)
    ├── Se totalPrice ausente e rawPrices: inferFinancialValues (fallback legado)
    ├── Pre-persistence assertion (DEV): verifica qty×price ≈ totalPrice
    ├── Firestore write:
    │     ├── Se existe (dedup): updateDoc {qty: increment, price, totalPrice, status}
    │     └── Se novo: setDoc {id, name, qty, price, totalPrice, status, createdAt}
    └── touchRoom (atualiza timestamp da sala)
        │
        ▼
  useFirebaseSync (onSnapshot)                    🟡 EVENTO — REATIVO
    ├── onSnapshot itemsCol → map → setItems
    ├── hydrata: id, name, categoryId, qty, status, createdAt, price, totalPrice
    └── sort por createdAt
        │
        ▼
  useShoppingListStats (useMemo)                  🟢 SÍNCRONO — DERIVADO
    ├── pending/bought/skip counts
    ├── subtotal = totalPrice ?? price×qty
    ├── spent, projected
    └── itemsByCategory, categoryReports
        │
        ▼
  ItemRow (render)                                 🟢 SÍNCRONO
    ├── totalPrice = item.totalPrice ?? price×qty
    ├── Display BRL
    └── Assertion DEV (se totalPrice != price×qty)
```

### 8.2 Fluxo Manual (Texto)

```
AddForm → detectItemSegments
        → parseList (parseSimpleList.ts)
          → extractPrice → extractQuantity → extractAllPrices
          → inferFinancialValues (preferTotalInference: false)
          → categorizeBulk
          → ParsedItem
        → onAddParsed (handleBulkImportItem)
        → [mesmo fluxo acima a partir de handleBulkImportItem]
```

---

## 9. CENÁRIOS DE FALHA

### 9.1 Gemini Falha

```
O quê: Gemini API retorna erro (timeout, 500, quota exhausted)
Impacto:
  - Scheduler detecta erro → recordCircuitFailure
  - Se quota error + 3 consecutivos → circuit breaker OPEN (15 min)
  - Retry loop (até 3 tentativas com backoff)
  - Se todas falham → completeEnrichment(fingerprint, false) → dead letter
  - Categorização local (categorizer.ts) continua funcionando
  - L1 dictionary continua servindo entradas existentes
  - Nenhum item é perdido — apenas não recebe enriquecimento Gemini
Proteções:
  - Circuit breaker, RPM limiter, retry backoff, dead letter
  - Fallback determinístico: heuristic categorization
```

### 9.2 Firestore Falha

```
O quê: Firestore indisponível (rede, servidor, regras de segurança)
Impacto:
  - onSnapshot error → console.error + isReady=false
  - useItemOperations: writeDoc/updateDoc/deleteDoc → catch → errorToast
  - handleBulkImportItem: setDoc/updateDoc → catch → (não há toast explícito, apenas importLockRef liberado)
  - useHistoryManagement: runTransaction → catch → errorToast
  - Gemini enrichment: upsertFirestore → catch silencioso (apenas métrica)
  - UI continua renderizando estado local (último snapshot do onSnapshot)
  - Novos itens NÃO são persistidos (sem queue de writes offline)
Proteções:
  - Firebase SDK gerencia reconexão automaticamente
  - onSnapshot reconecta quando Firestore volta
  - Nenhum dado local é perdido (mas writes offline não são enfileirados)
⚠️ Risco: VapoList NÃO tem suporte a writes offline. Se Firestore cair, writes são perdidos.
```

### 9.3 Internet Cai

```
O quê: Cliente perde conectividade
Impacto:
  - Firestore onSnapshot pausa (dados locais ficam stale)
  - Qualquer write falha (sem queue offline)
  - Gemini scheduler falha (sem chamadas de API)
  - NFC-e lookup falha (fetchNFCeHtml → erro)
  - UI continua exibindo último estado conhecido
  - useFeedback.isOnline = false (exibido na UI?)
Proteções:
  - Nenhum queue de writes offline
  - Nenhum service worker para cache de dados
  - Dados são apenas o último snapshot do onSnapshot
⚠️ Risco CRÍTICO: VapoList NÃO funciona offline para writes.
```

### 9.4 Scheduler Morre

```
O quê: setInterval falha ou runtime error no processGeminiBatch
Impacto:
  - Se erro não capturado: o timer continua rodando (setInterval não morre com erro)
  - Se erro capturado: métrica registrada, próxima execução em 6s
  - Se schedulerRunning fica false: ninguém reinicia automaticamente
  - Enrichment queue acumula itens (até 100)
Proteções:
  - processGeminiBatch tem try/catch em todo lugar
  - bootstrap.ts inicia scheduler apenas uma vez
  - Se scheduler parar, queue acumula — restart manual ou reload
```

### 9.5 Cache Explode

```
O quê: L1 dictionary ou Gemini cache consomem muita memória
Impacto:
  - L1: 500 entradas × ~1KB = ~500KB — insignificante
  - Gemini cache: 500 entradas × ~2KB = ~1MB — insignificante
  - LRU evicção mantém tamanho controlado
  - Nunca vai "explodir" — limites fixos
```

### 9.6 Queue Lotar

```
O quê: Enrichment queue atinge 100 itens
Impacto:
  - enqueueEnrichment retorna false
  - Novos itens elegíveis não entram na fila
  - Itens existentes continuam sendo processados
  - Quando a fila esvaziar, novos itens podem entrar
  - Métrica registrada (não visível na UI)
```

### 9.7 Structured Output Inválido

```
O quê: Gemini retorna JSON que não valida o schema
Impacto:
  - geminiClient.ts: JSON.parse → se falha, retorna []
  - Se parseia mas não é array → retorna []
  - Validação item por item: se falta campo obrigatório, descarta
  - Métrica: gemini:response:parse_error / invalid_schema / invalid_item
  - Nenhum dado corrompido — apenas itens não enriquecidos
```

### 9.8 Circuit Breaker Abre

```
O quê: 3 falhas consecutivas de quota Gemini
Impacto:
  - isCircuitOpen() = true (por 15 minutos)
  - processGeminiBatch retorna imediatamente
  - Nenhuma chamada Gemini é feita
  - Queue acumula itens (até 100)
  - Após 15 min → HALF_OPEN → próxima tentativa
  - Se sucesso → CLOSED (normal)
  - Se falha → OPEN (mais 15 min)
```

---

## 10. COMO O VAPOLIST REALMENTE FUNCIONA HOJE

### 10.1 O Que Já Está Absurdamente Sólido

- **Invariant financeiro** (`financial/invariant.ts`): 62 testes, 343 linhas, cobre 4 cenários de correção. É o módulo mais maduro do projeto. `inferFinancialValues` com `preferTotalInference` é uma solução elegantemente simples para um problema complexo.

- **Cache L1/L2**: LRU com evicção, TTL, versionamento, cooldown de escrita. O dictionary.ts + repository.ts formam um sistema de cache perfeitamente dimensionado para o problema.

- **Circuit breaker + rate limiter**: State machine CLOSED→OPEN→HALF_OPEN com 15min de timeout, RPM sliding window, TPM splitting. É um sistema de governança Gemini digno de produção.

- **Feature flags**: 15 flags centralizadas com defaults seguros (`ENABLE_FIRESTORE_DICTIONARY=false`, `ENABLE_SEMANTIC_PIPELINE=false`). Permite ligar/desligar qualquer parte do sistema sem deploy.

- **Queue de enriquecimento**: Priorização por score, dead letter, cooldown, max retries. Não perde itens.

- **Shadow mode**: Toda a infraestrutura Gemini funciona, processa, loga — mas nunca escreve. Perfeito para validação longa.

- **PreferTotalInference flag**: Separação limpa entre modo manual (unit price) e NFC-e (total inference). Evita quebrar 16 tests existentes.

### 10.2 O Que Ainda É Frágil

- **Semantic pipeline desligado por default**: `ENABLE_SEMANTIC_PIPELINE=false`. O fingerprint engine e normalizer existem, têm 47+23 testes, mas o pipeline inteiro não roda em produção. É experimental.

- **Semantic pipeline não integrado ao parseSimpleList**: Apenas `convertNFCeItems` tem o pipeline semântico. Para itens manuais, não há enriquecimento.

- **~~`updatePrice` sem totalPrice~~** ✅ Fix: `useItemOperations.ts:153-155` agora escreve `price` + `totalPrice` (derivado como `price × qty`).

- **NFC-e column guessing**: Funciona para SEFAZ-AM e tabelas HTML genéricas, mas é frágil para layouts desconhecidos. Não há fallback de extração.

- **Sem queue de writes offline**: Se o Firestore cair, writes são perdidos. Dados locais não têm buffer.

### 10.3 Partes que Parecem Big Tech

- **Gemini scheduler**: Intervalo de 6s, batch de 25, RPM limit, TPM split, retry com backoff, circuit breaker, cache, shadow mode, structured outputs, dead letter. Isso parece infraestrutura de ML em produção.

- **Feature flags com shadow mode**: A capacidade de rodar Gemini em modo shadow, processar tudo, medir tudo, mas nunca escrever, é um padrão que só times maduros implementam.

- **LRU L1/L2 cache**: Cache local com 500 entradas, evicção LRU, lookup L2 assíncrono com promoção automática. Não é trivial.

- **Financial invariant com 4 regras**: `OK`, `UNIT_DUPLICATED_FROM_TOTAL`, `TOTAL_PRIORIZED_RECALCULATION`, `SINGLE_PRICE_TREATED_AS_TOTAL`. É uma máquina de inferência financeira compacta.

### 10.4 Partes que Ainda São Experimentais

- **Semantic fingerprint + normalizer**: 150+148 linhas, bem testados, mas `ENABLE_SEMANTIC_PIPELINE=false`. Ninguém viu isso rodar em produção ainda.

- **Gemini enrichment**: Todo o runtime Gemini (scheduler, queue, circuit breaker, cache) funciona, mas com `ENABLE_FIRESTORE_DICTIONARY=false`, nada persiste. Está em shadow mode. É experimental.

- **Structured outputs com Gemini**: `ENABLE_GEMINI_STRUCTURED_OUTPUTS=true` envia schema, mas se Gemini não suportar o schema corretamente (modelo flash pode ter limitações), o fallback é silencioso (retorna []).

- **Confidence escalation**: O módulo existe (59 linhas) mas `ENABLE_CONFIDENCE_ESCALATION=true` — nunca foi testado em cenário real com ocorrências acumuladas.

### 10.5 Partes que Sustentariam Produção Real

- **Firebase Firestore** com regras de segurança: `firestore.rules`, `firebase.json`. Configurado para produção.

- **Autenticação anônima + Google**: `authContext.ts`, `authProvider.tsx`. Proveu em produção.

- **PWA**: `vite-plugin-pwa`, `public/version.json`. Service worker para cache de assets.

- **Firestore onSnapshot**: Tempo real com reconexão automática. Padrão Firebase consolidado.

- **Validação de inputs**: `validateItemName`, `validateFinancialItem`, `firestorePayloadValidator`. Sanitização em toda entrada.

- **Toast + feedback**: `TopToastContext`, `useFeedbackToast`. UI de feedback funcional.

- **Export PDF**: `ExportService.ts` com jsPDF + autoTable. Gera PDF completo com itens, subtotais, totais.

- **Histórico mensal**: `useHistoryManagement` com `buildMonthSnapshot`, `finalizeCurrentMonth`, `YearSummary`. Sistema de fechamento mensal confiável.

### 10.6 Partes que Ainda Dependem de Validação Longa

- **Gemini enrichment pipeline**: Precisa de semanas de shadow mode para validar:
  - Precisão das respostas Gemini (structured outputs)
  - Eficácia do rate limiter (10 RPM é suficiente?)
  - Taxa de acerto do cache (quantas chamadas repetidas evita?)
  - Eficácia do confidence escalation
  - Qualidade do fallback determinístico

- **SINGLE_PRICE_TREATED_AS_TOTAL**: A heurística de tratar preço único como total em NFC-e precisa de validação com centenas de notas fiscais reais. Pode ter falsos positivos.

- **Invariant financeiro em produção**: As 4 regras de correção funcionam em testes unitários, mas precisam de validação com dados reais de usuários.

### 10.7 Nível Real de Maturidade Arquitetural

```
Categorias:

🔒 Produção-pronta (maduro, testado, em uso):
  - Firebase Auth + Firestore
  - Parser de texto (parseSimpleList)
  - Categorização heurística (categorizer)
  - CRUD de itens (useItemOperations)
  - Stats memoizados (useShoppingListStats)
  - Histórico mensal (useHistoryManagement)
  - Export PDF (ExportService)
  - Invariant financeiro core (validateFinancialInvariant)
  - Feature flags
  - Toast/feedback UI
  - Validação de inputs

🧪 Experimental (bem feito, testado, mas desligado):
  - Semantic pipeline (fingerprint, normalizer, dictionary)
  - Gemini enrichment (scheduler, queue, circuit breaker, cache)
  - Shadow mode
  - Structured outputs

🔧 Funcional mas com gaps conhecidos:
  - NFC-e parser (column guessing frágil)
  - ~~updatePrice sem totalPrice~~ ✅ Fix: totalPrice derivado e escrito sincronamente
  - Sem suporte a writes offline
  - Sem enfileiramento de writes
  - Semantic pipeline não integrado ao parser manual

⚠️ Não implementado (risco conhecido):
  - Queue de writes offline
  - Cache de dados para uso offline
  - Retry de writes falhos
  - Cross-client sync de customCategories sem race condition
```

### 10.8 Maior Risco Técnico Atual

**Ausência de suporte offline para writes.**

Se a internet cair ou o Firestore ficar indisponível:
- Usuário pode adicionar/modificar itens na UI (React state local)
- Mas os writes falham silenciosamente (catch → errorToast)
- Ao recarregar a página, todas as alterações são perdidas (estado volta ao último onSnapshot)
- Não há buffer de writes, não há retry, não há notificação clara ao usuário

Comparado com a complexidade do Gemini runtime (scheduler, circuit breaker, queue, backoff), a falta de um mecanismo básico de writes offline é uma assimetria arquitetural significativa.

### 10.9 Maior Mérito Técnico Atual

**A camada de inferência financeira** (`inferFinancialValues`) **com binário modo manual vs NFC-e** (`preferTotalInference`).

É um design que:
1. Resolve o problema real (parser não sabe se 1 preço é unit ou total)
2. Não quebra o comportamento existente (default = unit price)
3. É ativado apenas no contexto certo (NFC-e com flag true)
4. É deterministicamente testável (62 testes, 0 falsos positivos)
5. Produz metadata auditável (confidence, snapshot, originalValues, metrics)
6. É idempotente (chamar múltiplas vezes produz mesmo resultado)
7. Protege contra inflação financeira em 4 downstream consumers
8. Tem assertion runtime em DEV para detectar inconsistências

É a peça de engenharia mais madura de todo o sistema.
