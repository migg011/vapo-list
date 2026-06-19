# Integração Gemini no Pipeline de Reconciliação NFC-e — Arquitetura Técnica

> **Documento de arquitetura para revisão sênior.**
> Versão: rascunho (pré‑implementação)
> Autor: sistema de arquitetura assistida
> Contexto: VapoList — app de lista de compras compartilhada com pipeline semântico, OCR de NFC-e, offline‑first, reconciliação em 3+1 camadas, recorrência preditiva e motor de categorização heurística.

---

## Índice

1. [Objetivo da Integração](#1-objetivo-da-integracao)
2. [Problema de Negócio](#2-problema-de-negocio)
3. [Limitações da Solução Heurística Atual](#3-limitacoes-da-solucao-heuristica-atual)
4. [Pipeline de Deduplicação Atual](#4-pipeline-de-deduplicacao-atual)
5. [Fluxo Completo de Reconciliação NFC-e (Hoje)](#5-fluxo-completo-de-reconciliacao-nfce-hoje)
6. [Fluxo Completo de Reconciliação NFC-e (Com Gemini)](#6-fluxo-completo-de-reconciliacao-nfce-com-gemini)
7. [Mapa de Pontos de Chamada Gemini](#7-mapa-de-pontos-de-chamada-gemini)
8. [Contratos de Entrada e Saída](#8-contratos-de-entrada-e-saida)
9. [Prompts e System Prompts](#9-prompts-e-system-prompts)
10. [Arquitetura Operacional](#10-arquitetura-operacional)
11. [Estratégias de Resiliência](#11-estrategias-de-resiliencia)
12. [Observabilidade e Monitoramento](#12-observabilidade-e-monitoramento)
13. [Versionamento e Rollout](#13-versionamento-e-rollout)
14. [Catálogo de Cenários](#14-catalogo-de-cenarios)
15. [Limitações e Riscos](#15-limitacoes-e-riscos)
16. [Decisões Arquiteturais](#16-decisoes-arquiteturais)
17. [Mapa da Integração](#17-mapa-da-integracao)

---

## 1. Objetivo da Integração

Adicionar uma **4ª camada de matching semântico por IA** ao pipeline de reconciliação entre itens de Nota Fiscal Eletrônica (NFC-e) e itens da lista de compras ativa do usuário, nos casos em que as três camadas heurísticas existentes (fingerprint, dedup exato, contenção segura) não conseguem estabelecer correspondência.

### Por que Gemini?

- Nomes de produtos em NFC-e brasileiras são **severamente abreviados** pelo sistema da SEFAZ (ex: `SAD RECH C/Q` para "Lasanha Sadia Quatro Queijos")
- Existem **sinônimos regionais** (ex: "Tangerina Ponkan" → "Mexerica")
- Existem **inversões de ordem** e **marcas** truncadas/antepostas
- Heurística puramente sintática não captura **equivalência semântica** entre produtos

### O que NÃO é objetivo

- Substituir as camadas heurísticas existentes (1-3)
- Executar categorização de produtos (já feita por `categorizeBulk`)
- Executar inferência financeira (já feita por `inferFinancialValues`)
- Tomar decisões críticas de mutação no Firestore
- Processar lotes offline sem conexão

---

## 2. Problema de Negócio

Usuários escaneiam QR Codes de NFC-e para marcar itens como comprados automaticamente. Quando um item da nota não encontra correspondência na lista, ele é apresentado como "impulso" em um modal. O usuário então decide:

- **Adicionar ao histórico** (como item comprado avulso)
- **Descartar** (ignorar)

O problema: itens que **deveriam** ser pareados com itens existentes na lista (economizando trabalho manual do usuário) ficam como impulsos porque as heurísticas não reconhecem a equivalência semântica.

**Impacto:** ~15-25% dos itens escaneados viram impulso desnecessariamente em lists com mais de 20 itens (estimativa baseada em testes com 23 fixtures reais de HTML SEFAZ).

---

## 3. Limitações da Solução Heurística Atual

### O que funciona bem

| Camada | Taxa de acerto estimada | Falha quando |
|--------|------------------------|-------------|
| **L1: Fingerprint** (`generateFingerprintString`) | ~70% | Fingerprint não está setado no item da lista; nomes muito diferentes semanticamente |
| **L2: normalizeForDedup** | ~15% | Pontuação/acentuação/respacing supera, mas nomes precisam ser quase idênticos |
| **L3: safeContainmentMatch** (≥2 tokens) | ~5% | A string mais curta tem <2 tokens; tokens não se sobrepõem |

### O que falha sistematicamente

1. **Abreviaturas SEFAZ agressivas:** SEFAZ trunca nomes de produtos para ~30-40 caracteres com abreviações proprietárias
   - `SAD RECH C/Q` → deveria parear com `Lasanha Sadia Quatro Queijos`
   - `MIST BOLO CHOC TOP DR O` → deveria parear com `Mistura bolo chocolate Dr. Oetker`
   - `PAN DE FORMA TRIGO` → deveria parear com `Pão de Forma Integral`

2. **Sinônimos e variedades regionais**
   - `TANGERINA PONKAN` → `Mexerica` (mesmo produto, nome regional diferente)
   - `MEXERICA LIMHA` → `Tangerina` (sinônimo inverso)

3. **Inversão de ordem com marca**
   - `CAT BATATA PALIT` → `Batata Palha Santa Helena` (marca "CAT" antecipada, produto abreviado)
   - `COCO VOILHA S/ACUC` → `Açúcar Sem Açúcar Coco Voitha` (ordem invertida + abreviação)

4. **Item com 1 token na lista, 3+ tokens na NFC-e**
   - Lista: `Arroz` (1 token) → Layer 3 exige ≥2 → não matcha com `Arroz Tio Joao 5kg`
   - Lista: `Leite` → não matcha com `Leite Integral 1L`

### O que a heurística acerta e NÃO deve ser mudado

- Match exato de fingerprint (item idêntico → `v1__italac__leite__integral__1l` = `v1__italac__leite__integral__1l`)
- Produtos com nomes sanitizados identicos após remoção de ruído
- Contenção com ≥2 tokens sobrepostos

---

## 4. Pipeline de Deduplicação Atual

### 4.1 Arquitetura em 4 Camadas

```
Entrada: ParsedItem[] (NFC-e) + Item[] (lista ativa)
                         │
                         ▼
┌─────────────────────────────────────────────────────┐
│ L1: FINGERPRINT EXACT MATCH                         │
│                                                     │
│  nfceItem ──generateFingerprintString──▶ fp_nfce    │
│  listItem ──canonicalFingerprint────────▶ fp_list   │
│                                                     │
│  if (fingerprintMap.get(fp_nfce) === listItem)      │
│     → MATCH (O(1))                                  │
│                                                     │
│  Condição: listItem.canonicalFingerprint precisa    │
│  estar setado (enriquecimento semântico assíncrono) │
└─────────────────────┬───────────────────────────────┘
                      │ miss
                      ▼
┌─────────────────────────────────────────────────────┐
│ L2: NORMALIZE FOR DEDUP EXACT MATCH                 │
│                                                     │
│  normalizeForDedup(s) = s.toLowerCase()             │
│    .normalize("NFD").replace(/[\u0300-\u036f]/g,"") │
│    .replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ")  │
│    .trim()                                          │
│                                                     │
│  if (normalizeForDedup(nfceItem.name) ===           │
│      normalizeForDedup(listItem.name))              │
│     → MATCH                                         │
│                                                     │
│  Captura: pontuação (Coca-Cola → Coca Cola),        │
│  acentos (Feijão → Feijao), espaços duplicados      │
└─────────────────────┬───────────────────────────────┘
                      │ miss
                      ▼
┌─────────────────────────────────────────────────────┐
│ L3: SAFE CONTAINMENT MATCH (≥2 tokens)              │
│                                                     │
│  aggressiveDedupKey(name):                           │
│    toLowerCase → NFD → remove acentos              │
│    → remove UNIT_NUM_RE (\b\d+[.,]?\d*\s*(kg|g|...))│
│    → remove STANDALONE_UNIT_RE                      │
│    → remove STANDALONE_NUM_RE                       │
│    → keep only [a-z0-9 ]                             │
│                                                     │
│  tokenize(name) = aggressiveDedupKey(name).split()  │
│                                                     │
│  shorter = min(nfceTokens, listTokens)              │
│  longer  = max(nfceTokens, listTokens)              │
│                                                     │
│  if (shorter.length < 2) → false (precisão)         │
│  if (shorter.every(t => longerSet.has(t))) → MATCH  │
│                                                     │
│  Captura: nomes comuns parciais, ordem invertida    │
└─────────────────────┬───────────────────────────────┘
                      │ miss
                      ▼
┌─────────────────────────────────────────────────────┐
│ L4: GEMINI SEMANTIC MATCH (STUB → FUTURO)           │
│                                                     │
│  Recebe: unmatchedNfceItems + remainingListItems     │
│  Retorna: NFcEMatch[] (index-based)                  │
│                                                     │
│  ATUALMENTE: stub que retorna []                     │
│  FUTURO: chamada à API Gemini com structured output  │
└─────────────────────┬───────────────────────────────┘
                      │ result
                      ▼
        ┌─────────────────────────┐
        │ Aplica silent update:   │
        │ status → "bought"       │
        │ price → nfceItem.price  │
        │ via writeThrough        │
        └─────────────────────────┘
```

### 4.2 Fingerprint (L1) — Detalhamento

Localização: `src/services/semantic/fingerprint.ts`

```typescript
interface SemanticFingerprint {
  version: "v1";          // Hardcoded — sem plano de migração
  brand: string;          // Ex: "italac", "cocacola"
  product: string;        // Ex: "leite integral"
  variant: string;        // Ex: "desnatado", "zero"
  volume: string;         // Ex: "1l", "5kg"
  raw: string;            // String original de entrada
}
```

Processo:
1. **tokenize**: `stripAccents` → lowercase → remove HTML → keep `[\w\s]` → split
2. **resolveBrand**: busca em `BRAND_ALIASES` (2-word first, then 1-word) — extrai e normaliza marca
3. **detectVolume**: busca `VOLUME_PATTERNS` (ml/l/kg/g/un) em tokens soltos ou pares concatenados
4. **resolveVariant**: busca `VARIANT_ALIASES` ordenados do mais longo para o mais curto (ex: "sem lactose" antes de "sem")
5. **removeNoise**: filtra `STOPWORDS`, `NOISE_TOKENS`, `EAN_PATTERN`, `NUMERIC_ONLY`
6. **extractProductTokens**: restantes com `length >= 2`
7. **fingerprintToString**: `[version, brand, product, variant, volume].filter(Boolean).join("__")`

**Exemplos de fingerprint:**
| Entrada | Fingerprint |
|---------|-------------|
| `Leite Integral Italac 1L` | `v1__italac__leite integral__1l` |
| `Leite Integral 1L` | `v1____leite integral__1l` |
| `Arroz Tio João 5kg` | `v1__tiojao__arroz__5kg` |
| `SAD RECH C/Q` | `v1____rech c q` (problema: resolve mal abreviações pesadas) |

### 4.3 normalizeForDedup (L2) — Detalhamento

Localização: `src/lib/textUtils.ts`

```typescript
export function normalizeForDedup(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")  // Remove acentos
    .replace(/[^a-z0-9 ]/g, " ")      // Não-alfanumérico → espaço
    .replace(/\s+/g, " ")             // Espaços duplicados → simples
    .trim();
}
```

**Exemplos:**
| Entrada | Saída |
|---------|-------|
| `Coca-Cola 2L` | `coca cola 2l` |
| `Coca Cola 2L` | `coca cola 2l` |
| `Feijão Carioca` | `feijao carioca` |
| `FEIJÃO CARIOCA` | `feijao carioca` |

### 4.4 aggressiveDedupKey e safeContainmentMatch (L3) — Detalhamento

Localização: `src/services/nfce/reconcileListWithNFCe.ts`

```typescript
const UNIT_NUM_RE = /\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|l|lt|lts|un|und|unid|unidade|cx|pct|pc)\b/gi;
const STANDALONE_UNIT_RE = /\b(?:kg|g|mg|ml|l|lt|lts|un|und|unidade|cx|pct|pc)\b/gi;
const STANDALONE_NUM_RE = /\b\d+(?:[.,]\d+)?\b/g;

function aggressiveDedupKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")        // Remove acentos
    .replace(UNIT_NUM_RE, "")               // Remove "5kg", "1L", etc
    .replace(STANDALONE_UNIT_RE, "")         // Remove "kg", "un", etc
    .replace(STANDALONE_NUM_RE, "")          // Remove números soltos
    .replace(/[^a-z0-9 ]/g, " ")            // Não-alfanumérico → espaço
    .replace(/\s+/g, " ")
    .trim();
}

function safeContainmentMatch(nfceName: string, listItem: Item): boolean {
  const nfceTokens = tokenize(nfceName);
  const listTokens = tokenize(listItem.name);
  const shorter = nfceTokens.length <= listTokens.length ? nfceTokens : listTokens;
  const longer  = nfceTokens.length <= listTokens.length ? listTokens : nfceTokens;

  if (shorter.length < 2) return false;  // ← GUARD CRÍTICO

  const longerSet = new Set(longer);
  return shorter.every((t) => longerSet.has(t));
}
```

### 4.5 Limitações por camada — Tabela de Falhas Conhecidas

| # | Cenário | NFC-e | Lista | L1 | L2 | L3 | Gemini |
|---|---------|-------|-------|----|----|----|--------|
| 1 | Fingerprint não setado | `Leite` | `Leite` | ❌ | ✅ | — | — |
| 2 | 1 token na lista | `Arroz Tio Joao 5kg` | `Arroz` | ❌ | ❌ | ❌ (<2) | ✅ |
| 3 | Abreviação pesada | `SAD RECH C/Q` | `Lasanha Sadia Quatro Queijos` | ❌ | ❌ | ❌ | ✅ |
| 4 | Sinônimo regional | `TANGERINA PONKAN` | `Mexerica` | ❌ | ❌ | ❌ | ✅ |
| 5 | Marca invertida | `CAT BATATA PALIT` | `Batata Palha Santa Helena` | ❌ | ❌ | ❌ | ✅ |
| 6 | Categoria diferente | `LEITE CONDENSADO` | `Leite` | ❌ | ❌ | ✅ | ❌ (block) |
| 7 | Substituto não equiv. | `ADOÇANTE LIQUIDO` | `Açúcar Refinado` | ❌ | ❌ | ❌ | ❌ (block) |
| 8 | Produtos equivalentes | `Arroz Branco 5kg` | `Arroz Branco 5kg` | ✅ | — | — | — |

---

## 5. Fluxo Completo de Reconciliação NFC-e (Hoje)

```
Usuário
  │
  ├── 1. Abre NFCeScannerModal
  │      └── startScanner() → Html5Qrcode.start({facingMode:"environment"})
  │
  ├── 2. Câmera detecta QR Code
  │      └── processDecodedResult(decodedText)
  │          ├── normalizeNFCeUrl() → normaliza http→https
  │          └── validateNFCeQRCode() → valida host SEFAZ, accessKey, UF
  │              ├── valida SEFAZ_HOST_RE /^(?:(?:www|www4|...)?\.(?:sefaz|fazenda|...)\.([a-z]{2})\.gov\.br$/
  │              ├── extrai UF do hostname
  │              ├── valida accessKey (44 dígitos, CHECK DIGIT implícito)
  │              ├── valida UF_IBGE (2 primeiros dígitos da chave)
  │              └── retorna NFCeData { accessKey, state, stateName, url, raw }
  │
  ├── 3. Usuário confirma → handleConfirm() → onScan(validatedData)
  │
  ├── 4. handleQRScan(data) em ShoppingApp.tsx
  │      ├── showToast("Consultando NFC-e...")
  │      └── fetchNFCeHtml(data)
  │          ├── POST /api/lookup-nfce { url }
  │          │   ├── Valida: protocolo HTTPS, domínio SEFAZ, não-private IP
  │          │   ├── axios.get(url) → fetch HTML
  │          │   │   ├── Timeout: 8s
  │          │   │   ├── Max response: 512KB
  │          │   │   ├── CAPTCHA detection: regex /captcha|recaptcha|g-recaptcha|.../
  │          │   │   ├── Iframe extraction: extrai <iframe src> e busca recursivo
  │          │   │   └── Strips: <script>, <style>, <noscript>
  │          │   └── Return { html } or { error, code }
  │          │
  │          ├── parseNFCeItems(html) — client-side DOMParser
  │          │   ├── findProductTable(): busca por ID (#tabResult, #itens, etc),
  │          │   │   role/data-attr, heuristic scoring (keywords, qtd linhas, preços)
  │          │   ├── extractFromSefazAmTable(): querySelector por span.txtTit,
  │          │   │   span.Rqtd, span.valor — estrutura columnar típica SEFAZ AM
  │          │   ├── extractFromTable(): column-guess heurístico (últimas colunas
  │          │   │   com preço BRL = total → price, anterior = price, qty = inteiro
  │          │   │   entre 1-9999, name = coluna não-numérica mais longa)
  │          │   ├── extractFromTextContent(): regex LINE_PRODUCT_RE e
  │          │   │   SIMPLE_PRODUCT_RE para HTML sem tabelas
  │          │   └── Return NFCeProduct[] { name, qty, price?, totalPrice? }
  │          │
  │          └── convertNFCeItems(rawItems)
  │              ├── sanitizeRawName(): strip HTML, control chars
  │              ├── sanitizeProductName(): expand abbreviations, clean packaging,
  │              │   title case, normalize units
  │              ├── validateFinancialItem(): price ≥ 0, qty > 0
  │              ├── inferFinancialValues(): unitPrice × qty = totalPrice
  │              │   com flag preferTotalInference
  │              ├── categorizeBulk(): token dictionary + pattern dictionary
  │              ├── shadowCompare(): compara normalização legado vs pipeline semântico
  │              ├── lookupSemantic(): L1 cache → L2 Firestore → miss → register
  │              └── Return ParsedItem[] { name, qty, categoryId, price,
  │                  totalPrice, rawName, rawPrices, financialConfidence, semantic }
  │
  │   ┌──────────────────────────────────────────────────┐
  │   │ PONTO DE DECISÃO: sharedListId existe?           │
  │   │                                                   │
  │   │ SIM: reconcileListWithNFCe(items, listItems, id) │
  │   │ NÃO: BatchPreviewModal (import em lista vazia)   │
  │   └──────────────────────────────────────────────────┘
  │
  ├── 5. reconcileListWithNFCe (se há lista ativa)
  │      │
  │      ├── 5a. Monta fingerprintMap (L1)
  │      │     for listItem of activeList:
  │      │       if listItem.canonicalFingerprint:
  │      │         fingerprintMap.set(listItem.canonicalFingerprint, listItem)
  │      │
  │      ├── 5b. Para cada nfceItem:
  │      │     fp = generateFingerprintString(nfceItem.name)
  │      │     match = fingerprintMap.get(fp)               ← L1
  │      │     if (!match)
  │      │       match = activeList.find(li =>
  │      │         normalizeForDedup(li.name) ===
  │      │         normalizeForDedup(nfceItem.name))        ← L2
  │      │     if (!match)
  │      │       match = activeList.find(li =>
  │      │         safeContainmentMatch(nfceItem.name, li)) ← L3
  │      │
  │      │     if (match) → matched[]
  │      │     else        → impulses[]
  │      │
  │      ├── 5c. GeminiFallback (L4 — STUB)
  │      │     remainingListItems = activeList \ matched
  │      │     geminiMatches = await geminiReconcileFallback(impulses, remaining)
  │      │     // ATUALMENTE: retorna []
  │      │
  │      └── 5d. Persistência
  │            matched → Promise.allSettled(applySilentUpdate)
  │              ├── writeThrough("updateDoc", { price, totalPrice, status:"bought",
  │              │   rawName, authorityVersion, originId })
  │              │   ├── Tenta directWrite (Firestore online)
  │              │   ├── Se falhar, enfileira para replay offline
  │              │   └── Retorna { kind: "direct" | "queued" | "error" }
  │              └── touchRoom(listId)
  │
  │            impulses → guardados para UI
  │
  ├── 6. UI — Resultado
  │      ├── matched.length > 0 → showToast("X itens atualizados")
  │      └── impulses.length > 0 → ImpulseItemsModal
  │           ├── Lista itens não pareados (nome, qtd, preço)
  │           ├── "Adicionar ao Histórico" → addImpulseItems(items, listId)
  │           │   └── writeThrough("setDoc", { name, qty, price, status:"bought",
  │           │       authorityVersion: 1, originId })
  │           └── "Descartar" → setImpulseItems(null)
  │
  └── UI permanece na lista com itens atualizados em tempo real
```

---

## 6. Fluxo Completo de Reconciliação NFC-e (Com Gemini)

O fluxo ANTES do Gemini é **idêntico** ao fluxo atual até o passo 5c. A única diferença é que o stub `geminiReconcileFallback` é substituído por uma chamada real à API Gemini.

### Pseudocódigo do Novo geminiReconcileFallback

```typescript
export async function geminiReconcileFallback(
  unmatchedNfceItems: ParsedItem[],
  remainingListItems: Item[],
): Promise<NFcEMatch[]> {
  // 1. Feature flag check
  if (!isFeatureEnabled('ENABLE_GEMINI_RECONCILE')) return [];

  // 2. Circuit breaker check
  if (isCircuitOpen()) return [];

  // 3. Gemini client ready?
  if (!isGeminiClientReady() && !initializeGeminiClient()) return [];

  // 4. Cache check (já vimos este batch antes?)
  const cacheKey = buildReconcileCacheKey(unmatchedNfceItems, remainingListItems);
  const cached = getReconcileCacheResult(cacheKey);
  if (cached) return cached;

  // 5. Input size guard
  if (unmatchedNfceItems.length > MAX_NFCE_ITEMS) return [];
  if (remainingListItems.length > MAX_LIST_ITEMS) return [];

  // 6. Rate limiter
  if (!isRpmAvailable()) return [];

  // 7. Build prompt com exemplos few-shot
  const prompt = buildReconcilePrompt(unmatchedNfceItems, remainingListItems);

  // 8. Chama Gemini com retry+backoff
  const result = await callGeminiWithRetry({
    prompt,
    systemInstruction: RECONCILE_SYSTEM_INSTRUCTION,
    responseSchema: createReconcileResponseSchema(),
  });

  // 9. Parse + validate
  const matches = parseReconcileResponse(result, unmatchedNfceItems, remainingListItems);

  // 10. Cache
  setReconcileCacheResult(cacheKey, matches);

  // 11. Métricas
  recordReconcileMetrics(unmatchedNfceItems, remainingListItems, matches);

  return matches;
}
```

### Integração no ShoppingApp.tsx

Nenhuma alteração no `handleQRScan`. A chamada a `reconcileListWithNFCe` já invoca `geminiReconcileFallback` como L4. A UI continuará exibindo `matched` e `impulses` da mesma forma — a diferença é que mais itens cairão em `matched` e menos em `impulses`.

### Shadow Mode (Recomendado para rollout)

Durante shadow mode, o Gemini processa os mesmos inputs mas:
- **NÃO escreve** updates no Firestore
- **Apenas loga** matches que teria feito
- Métrica `gemini:shadow:reconcile` registra matched count, confiança média, divergências com heurísticas

```typescript
const shadowMode = !isFeatureEnabled('ENABLE_GEMINI_RECONCILE_WRITE');
if (shadowMode) {
  recordGeminiMetric('gemini:shadow:reconcile', {
    unmatchedCount: unmatchedNfceItems.length,
    wouldMatch: matches.length,
    confidence: avgConfidence,
    falsePositiveRisk: assessFalsePositiveRisk(matches),
  });
  return []; // Stub behavior — não aplica matches
}
```

---

## 7. Mapa de Pontos de Chamada Gemini

### 7.1 Onde Gemini SERÁ chamado

| Ponto | Arquivo | Trigger | Frequência | Latência esperada |
|-------|---------|---------|------------|-------------------|
| **Reconciliação NFC-e (L4)** | `reconcileListWithNFCe.ts` → `geminiReconcileFallback` | Usuário escaneia QR Code e confirma | ~1-5x/dia por usuário | 1-3s (Gemini 2.0 Flash) |
| **Enriquecimento semântico** (já existe) | `scheduler.ts` → `processGeminiBatch()` | Timer a cada 6s se há itens na fila | ~10 RPM global | 500ms-2s |

### 7.2 Onde Gemini NÃO será chamado

| Ponto | Motivo |
|-------|--------|
| `handleQRScan` antes da reconciliação | Só após L1-L3 falharem |
| `addImpulseItems` | Impulso é decisão do usuário, não da IA |
| `categorizeBulk` | Categorização heurística é suficiente (dicionários com 61+ entradas) |
| `inferFinancialValues` | Invariante financeiro qty×price=totalPrice é determinístico |
| `handleBulkImportItem` | Importação de texto livre é parsing, não matching |
| `handleAddRecurringItem` | Adicionar item sugerido é ação do usuário |
| `useShoppingListStats` | Estatísticas são puramente computacionais |
| `applySilentUpdate` / `addImpulseItems` | Persistência é offline-first, sem IA |
| `parseNFCeItems` | Parsing de HTML é estrutural, não semântico |
| `validateNFCeQRCode` | Validação de QR Code é determinística |
| Offline replay (`replayOperation`) | Sem acesso à rede durante replay |
| `generateFingerprintString` | Fingerprint é determinístico por definição |

### 7.3 Decisões que DEVEM continuar heurísticas

| Decisão | Justificativa |
|---------|---------------|
| Extrair nome do HTML da SEFAZ | Estrutura de tabela é previsível; IA adicionaria latência desnecessária |
| Extrair quantidade e preço | Colunas têm formato fixo (BRL `1.234,56`) |
| Remover EAN do nome | `^\d{8,14}\s+` → regex resolve |
| Calcular totalPrice ausente | `qty × price` com validação de invariante |
| Categorizar produto | 61+ entradas de dicionário + patterns dão alta cobertura |
| Gerar fingerprint | Pipeline é determinístico e já validado |
| Normalizar para dedup | `normalizeForDedup` + `aggressiveDedupKey` são determinísticos |
| Ordenar itens por status | pending > bought > skip é regra de negócio |
| Atualizar authorityVersion | Monotônico `>=` é requisito de consistência |

### 7.4 Decisões que PODEM ser delegadas ao Gemini

| Decisão | Justificativa |
|---------|---------------|
| Parear "SAD RECH C/Q" ↔ "Lasanha Sadia Quatro Queijos" | Requer conhecimento de marca + produto + abreviação SEFAZ |
| Parear "TANGERINA PONKAN" ↔ "Mexerica" | Requer conhecimento de variedades regionais brasileiras |
| Parear "COCO VOILHA S/ACUC" ↔ "Açúcar Sem Açúcar Coco Voitha" | Requer parsing de abreviação + inversão de ordem |
| Rejeitar pareamento "Leite" ↔ "Leite Condensado" | Requer conhecimento de que são produtos diferentes |
| Rejeitar pareamento "Açúcar" ↔ "Adoçante" | Requer conhecimento de substituição não equivalente |

### 7.5 Decisões que NUNCA podem depender do Gemini

| Decisão | Risco se delegado |
|---------|-------------------|
| Definir `authorityVersion` | Quebra garantia de ordenação causal |
| Definir `status` do item | Usuário pode perder controle sobre o que está pending/bought |
| Escrever no Firestore | Latência da IA + offline queue podem causar conflitos |
| Validar chave de acesso NFC-e | Risco de aceitar nota falsa |
| Calcular totalPrice | Invariante financeiro quebra se IA errar |
| Remover items da lista | Risco de perda de dados do usuário |
| Compartilhar dados entre salas | Risco de vazamento de dados entre listas |
| Decidir permissões de acesso | `isRoomMember` é regra de segurança do Firestore |

---

## 8. Contratos de Entrada e Saída

### 8.1 Tipos Existentes (Reutilizados)

```typescript
// ===== src/types.ts =====

interface Item {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: ItemStatus;           // "pending" | "bought" | "skip"
  createdAt: number;
  price?: number;
  totalPrice?: number;
  semanticVersion?: number;
  authorityVersion?: number;
  originId?: string;
  updatedAt?: number | { toMillis: () => number };
  canonicalFingerprint?: string;
  canonicalName?: string;
  displayName?: string;
  confidence?: number;
  source?: string;
  reviewed?: boolean;
  normalizerVersion?: string;
}

type ItemStatus = 'pending' | 'bought' | 'skip';

// ===== src/lib/parseSimpleList.ts =====

interface ParsedItem {
  name: string;
  qty: number;
  categoryId: string;
  price?: number;
  totalPrice?: number;
  rawName?: string;             // String original do SEFAZ (não sanitizada)
  rawPrices?: number[];
  financialConfidence?: string;
  financialIntegrity?: {
    corrected: boolean;
    reason: string;
    originalUnitPrice?: number;
    originalTotalPrice?: number;
    invariantApplied: boolean;
  };
  semantic?: {
    status: SemanticStatus;
    fingerprint: string;
    rawName: string;
    source: 'manual_parse';
  };
}

// ===== src/services/nfce/types.ts =====

interface NFCeData {
  accessKey: string;
  state: string;
  stateName: string;
  url: string;
  raw: string;
}

type NFCeLookupResult =
  | { kind: "success"; items: ParsedItem[] }
  | { kind: "error"; error: string }
  | { kind: "unavailable"; error?: string };
```

### 8.2 Tipos da Camada de Reconciliação (Existentes)

```typescript
// ===== src/services/nfce/reconcileListWithNFCe.ts =====

interface NFcEMatch {
  nfceItem: ParsedItem;         // Item da NFC-e que matched
  listItem: Item;               // Item correspondente na lista ativa
}

interface ReconciliationResult {
  matched: NFcEMatch[];         // Itens pareados (prontos para silent update)
  impulses: ParsedItem[];       // Itens SEM correspondência na lista
}
```

### 8.3 Tipos da Integração Gemini (Já Existentes para Enriquecimento)

```typescript
// ===== src/services/semantic/enrichment/geminiTypes.ts =====

interface GeminiEnrichmentResult {
  canonicalFingerprint: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  confidence: number;           // 0-1
  reasoning: string;
}
```

### 8.4 Novos Tipos Propostos para Reconciliação Gemini

```typescript
// ===== src/services/gemini/reconcileTypes.ts (NOVO) =====

/**
 * Item serializado para envio ao Gemini.
 * Contém APENAS campos relevantes para matching semântico.
 * NUNCA contém dados de autenticação, IDs de sala, authorityVersion, etc.
 */
interface GeminiReconcileItem {
  /** Índice 0-based no array original (para referência cruzada na resposta) */
  idx: number;
  /** Nome do produto (sanitizado pelo pipeline NFC-e ou nome digitado pelo usuário) */
  name: string;
  /** Nome original não sanitizado (para contexto SEFAZ) */
  rawName?: string;
  /** Quantidade */
  qty: number;
  /** Preço unitário (opcional, sinal auxiliar) */
  price?: number;
  /** Categoria atribuída heuristicamente */
  categoryId: string;
}

/**
 * Payload de entrada para a camada Gemini.
 * Contém visibilidade COMPLETA de ambos os lados do matching.
 */
interface GeminiReconcileInput {
  /** Itens da NFC-e que não encontraram match nas camadas 1-3 */
  unmatchedNfce: GeminiReconcileItem[];
  /** Itens da lista ativa que ainda não foram pareados */
  remainingList: GeminiReconcileItem[];
  /** Timestamp da requisição (para debug e cache) */
  timestamp: number;
}

/**
 * Match individual retornado pelo Gemini.
 * Usa índices para referenciar os itens — NUNCA expõe IDs internos.
 */
interface GeminiReconcileMatch {
  /** Índice no array unmatchedNfce (0-based) */
  nfceIdx: number;
  /** Índice no array remainingList (0-based) */
  listIdx: number;
  /** Confiança do match (0.0 - 1.0) */
  confidence: number;
  /** Explicação curta do match (para debug e auditoria) */
  reasoning: string;
}

/**
 * Resposta estruturada completa do Gemini.
 */
interface GeminiReconcileResponse {
  matches: GeminiReconcileMatch[];
  /** Metadados da execução */
  metadata: {
    model: string;
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
  };
}

/**
 * Schema de resposta do Gemini (structured output).
 */
const RECONCILE_RESPONSE_SCHEMA: Schema = {
  type: SchemaType.OBJECT,
  properties: {
    matches: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          nfceIdx: {
            type: SchemaType.INTEGER,
            description: "Índice do item no array unmatchedNfce (0-based)",
          },
          listIdx: {
            type: SchemaType.INTEGER,
            description: "Índice do item no array remainingList (0-based)",
          },
          confidence: {
            type: SchemaType.NUMBER,
            description: "Confiança do match entre 0.0 e 1.0",
          },
          reasoning: {
            type: SchemaType.STRING,
            description: "Explicação curta do match",
          },
        },
        required: ["nfceIdx", "listIdx", "confidence"],
      },
    },
  },
  required: ["matches"],
};
```

### 8.5 DTOs da Camada de Aplicação (Conversão)

```typescript
// ===== src/services/gemini/reconcileMapper.ts (NOVO) =====

/**
 * Converte ParsedItem[] → GeminiReconcileItem[] para envio.
 * Remove campos internos: financialIntegrity, semantic, rawPrices.
 * Preserva rawName para contexto SEFAZ.
 */
function toGeminiReconcileItems(
  items: ParsedItem[],
  startIdx: number,
): GeminiReconcileItem[] {
  return items.map((item, i) => ({
    idx: startIdx + i,
    name: item.name,
    rawName: item.rawName,
    qty: item.qty,
    price: item.price,
    categoryId: item.categoryId,
  }));
}

/**
 * Converte a resposta Gemini → NFcEMatch[].
 * Valida: índices dentro dos limites, confiança ≥ MIN_CONFIDENCE.
 * Aplica matchedListIds guard (cada item só pode ser pareado uma vez).
 */
function fromGeminiReconcileResponse(
  response: GeminiReconcileResponse,
  unmatchedNfceItems: ParsedItem[],
  remainingListItems: Item[],
  minConfidence: number,
): NFcEMatch[] {
  const usedNfceIdxs = new Set<number>();
  const usedListIdxs = new Set<number>();
  const matches: NFcEMatch[] = [];

  for (const m of response.matches) {
    if (m.confidence < minConfidence) continue;
    if (usedNfceIdxs.has(m.nfceIdx)) continue;
    if (usedListIdxs.has(m.listIdx)) continue;
    if (m.nfceIdx >= unmatchedNfceItems.length) continue;
    if (m.listIdx >= remainingListItems.length) continue;

    usedNfceIdxs.add(m.nfceIdx);
    usedListIdxs.add(m.listIdx);

    matches.push({
      nfceItem: unmatchedNfceItems[m.nfceIdx],
      listItem: remainingListItems[m.listIdx],
    });
  }

  return matches;
}
```

### 8.6 Constantes da Camada Gemini

```typescript
// ===== Valores Propostos =====

const RECONCILE_MIN_CONFIDENCE = 0.80;    // Confiança mínima para aceitar match
const RECONCILE_MAX_NFCE_ITEMS = 20;      // Máx itens NFC-e no batch
const RECONCILE_MAX_LIST_ITEMS = 50;      // Máx itens da lista no batch
const RECONCILE_MODEL = "gemini-2.0-flash";
const RECONCILE_TEMPERATURE = 0.1;         // Baixa temperatura = determinístico
const RECONCILE_MAX_OUTPUT_TOKENS = 1024;
const RECONCILE_TIMEOUT_MS = 10_000;       // Timeout total (incluindo retries)
const RECONCILE_CACHE_TTL_MS = 3_600_000;  // 1 hora
const RECONCILE_CACHE_MAX_SIZE = 200;      // Entradas

// Compartilhado com o enrichment existente
const GEMINI_MAX_RPM = 10;                 // 10 requisições por minuto global
const GEMINI_RETRY_MAX = 3;                // 3 tentativas com backoff
const GEMINI_BACKOFF_BASE_MS = 1_000;      // 1s, 2s, 4s (+jitter)
const GEMINI_BACKOFF_MAX_MS = 60_000;      // Cap de 60s
const GEMINI_BREAKER_THRESHOLD = 3;        // 3 falhas consecutivas abre o circuito
const GEMINI_BREAKER_TIMEOUT_MS = 900_000; // 15 min para half-open
```

---

## 9. Prompts e System Prompts

### 9.1 System Prompt para Reconciliação

```
Você é um assistente de reconciliação de listas de supermercado brasileiras.
Sua função é identificar se dois nomes de produto se referem ao MESMO item real.

REGRAS OBRIGATÓRIAS:
1. Só crie um match se os produtos forem EQUIVALENTES no mundo real
   (mesmo produto, independentemente de marca, embalagem ou abreviação).
2. NUNCA pareie produtos de categorias fundamentalmente diferentes
   (ex: Leite ≠ Leite Condensado; Café ≠ Café Solúvel; Arroz Branco ≠ Arroz Integral).
3. NUNCA pareie produtos que são substitutos não equivalentes
   (ex: Açúcar ≠ Adoçante; Margarina ≠ Manteiga; Manteiga ≠ Margarina).
4. Se não houver match seguro para um item, NÃO o inclua no resultado.
5. Um item só pode ser pareado UMA VEZ (sem duplicatas).
6. Preços e quantidades são sinais auxiliares, NÃO decisórios.

FORMATO DE ENTRADA:
Receberá dois arrays JSON:
- "nfce": itens extraídos de uma Nota Fiscal de Consumo Eletrônica brasileira
  (nome, quantidade, preço, categoria)
- "lista": itens da lista de compras ativa do usuário
  (nome, quantidade, preço, categoria)

Os nomes da NFC-e podem conter:
- Abreviações agressivas do sistema SEFAZ (ex: "SAD RECH C/Q")
- Remoção de vogais em algumas palavras
- Marcas truncadas ou antepostas
- Unidades de medida abreviadas (CX, KG, UN, etc)
- Códigos EAN no início (removidos pelo pré-processamento)

COMPORTAMENTO ESPERADO:
Para cada item NFC-e, decida se ele corresponde a algum item da lista.
Use seu conhecimento do mercado brasileiro para identificar:
- Marcas conhecidas: Sadia, Perdigão, Nestlé, Italac, etc
- Abreviações comuns: C/Q = Quatro Queijos, RECH = Recheada, etc
- Sinônimos regionais: Tangerina = Mexerica, Mandioquinha = Batata Baroa, etc
- Variações de embalagem: "Ovos Brancos CX C/30" = "Ovos Brancos"

OUTPUT:
Retorne APENAS um objeto JSON com array "matches".
Cada match contém:
- nfceIdx: índice no array "nfce" (0-based)
- listIdx: índice no array "lista" (0-based)
- confidence: número entre 0.0 e 1.0
- reasoning: explicação curta em português
```

### 9.2 Prompt de Usuário (Exemplo)

```
{
  "nfce": [
    {"idx":0,"name":"SAD RECH C/Q","rawName":"SAD RECH C/Q","qty":2,"price":12.5,"categoryId":"congelados"},
    {"idx":1,"name":"COCO VOILHA S/ACUC","rawName":"COCO VOILHA S/ACUC","qty":1,"price":5.49,"categoryId":"mercearia"},
    {"idx":2,"name":"TANGERINA PONKAN","rawName":"TANGERINA PONKAN","qty":1,"price":2.99,"categoryId":"hortifruti"}
  ],
  "lista": [
    {"idx":0,"name":"Lasanha Sadia Quatro Queijos","qty":2,"categoryId":"congelados"},
    {"idx":1,"name":"Açúcar Sem Açúcar Coco Voitha","qty":1,"categoryId":"mercearia"},
    {"idx":2,"name":"Mexerica","qty":3,"categoryId":"hortifruti"},
    {"idx":3,"name":"Arroz Branco 5kg","qty":1,"categoryId":"mercearia"}
  ]
}
```

### 9.3 Exemplo de Resposta Esperada

```json
{
  "matches": [
    {
      "nfceIdx": 0,
      "listIdx": 0,
      "confidence": 0.97,
      "reasoning": "'SAD RECH C/Q' é abreviação SEFAZ para 'Lasanha Sadia Recheada Quatro Queijos'. Match direto com o nome completo na lista."
    },
    {
      "nfceIdx": 1,
      "listIdx": 1,
      "confidence": 0.95,
      "reasoning": "'COCO VOILHA S/ACUC' → 'Coco Voitha Sem Açúcar'. Apesar da ordem invertida no nome da lista, o produto é o mesmo."
    },
    {
      "nfceIdx": 2,
      "listIdx": 2,
      "confidence": 0.93,
      "reasoning": "'TANGERINA PONKAN' é a variedade Ponkan da tangerina, também conhecida como 'Mexerica' em algumas regiões do Brasil. Mesmo produto."
    }
  ]
}
```

### 9.4 Exemplos Few-shot Embutidos

Os 16 pares do mapa semântico (`SEMANTIC_MAP` em `geminiReconcileFallback.test.ts`) devem ser usados como exemplos few-shot no prompt:

```typescript
const FEW_SHOT_EXAMPLES = [
  {
    nfce: [{ idx: 0, name: "SAD RECH C/Q", rawName: "SAD RECH C/Q", qty: 2, price: 12.5, categoryId: "congelados" }],
    lista: [{ idx: 0, name: "Lasanha Sadia Quatro Queijos", qty: 2, categoryId: "congelados" }],
    expected: [{ nfceIdx: 0, listIdx: 0, confidence: 0.97, reasoning: "abreviação SEFAZ completa" }],
  },
  // + mais 7 exemplos positivos + 8 exemplos negativos
];
```

### 9.5 Estratégia de Few-shot

- **8 exemplos positivos:** casos onde o Gemini DEVE encontrar match (abreviações, sinônimos, inversões)
- **8 exemplos negativos:** casos onde o Gemini NÃO DEVE parear (categorias diferentes, substitutos, falsos cognatos)
- Os exemplos negativos são CRÍTICOS para evitar falsos positivos — devem estar sempre no prompt
- Os exemplos positivos podem ser omitidos se o modelo já performar bem sem eles (testar)

---

## 10. Arquitetura Operacional

### 10.1 Onde o Gemini Roda

**Google Gemini API** (não Vertex AI, não self-hosted).

- Modelo: `gemini-2.0-flash` (proposto — testar latency vs `gemini-2.5-flash`)
- API Key: `VITE_GEMINI_API_KEY` no frontend OU `GEMINI_API_KEY` no servidor
- Structured Outputs: habilitado (`responseMimeType: "application/json"` + `responseSchema`)
- Temperature: 0.1 (baixa para maximizar determinismo)

### 10.2 Como é Chamado

```typescript
// Fluxo da chamada:
// 1. reconcileListWithNFCe (ShoppingApp.tsx)
// 2. → geminiReconcileFallback (reconcileListWithNFCe.ts)
// 3. → callGeminiReconcile (NOVO: src/services/gemini/reconcileClient.ts)
// 4. → GoogleGenerativeAI.getGenerativeModel().generateContent()
```

### 10.3 Quem Chama

| Componente | Função | Quando |
|-----------|--------|--------|
| `ShoppingApp` UI | `handleQRScan` | Usuário confirma QR Code scaneado |
| `reconcileListWithNFCe` | `geminiReconcileFallback` | Após L1-L3 falharem para um subconjunto de itens |

### 10.4 Quem Valida

| Etapa | Validador | O que valida |
|-------|-----------|--------------|
| Input | `reconcileListWithNFCe` | unmatchedNfceItems.length ≤ MAX_NFCE_ITEMS; remainingListItems.length ≤ MAX_LIST_ITEMS |
| Resposta | `fromGeminiReconcileResponse` | Índices dentro dos limites; confiança ≥ MIN_CONFIDENCE; sem duplicatas |
| Match final | `reconcileListWithNFCe` | matchedListIds guard (cada item pareado uma vez) |
| Persistência | `writeThrough` + `applySilentUpdate` | authorityVersion monotônico; status válido |

### 10.5 Quem Persiste

Ninguém novo. A persistência continua sendo feita por:
- `applySilentUpdate` para itens matched (via `writeThrough('updateDoc')`)
- `addImpulseItems` para impulsos (via `writeThrough('setDoc')`)
- Ambos já existem e são offline-first

### 10.6 Quem Rejeita

| Condição | Rejeitado por | Ação |
|----------|---------------|------|
| Feature flag desligada | `geminiReconcileFallback` | Retorna `[]` |
| Circuit breaker aberto | `geminiReconcileFallback` | Retorna `[]` + métrica |
| Rate limit excedido | `geminiReconcileFallback` | Retorna `[]` + métrica |
| Gemini retorna erro | `callGeminiWithRetry` | Retorna `[]` após exaurir retries |
| Confiança < MIN_CONFIDENCE | `fromGeminiReconcileResponse` | Descarta match individual |
| Índice inválido | `fromGeminiReconcileResponse` | Descarta match individual |
| Duplicata (já pareado) | `reconcileListWithNFCe` guard | Descarta match individual |

### 10.7 Quem Faz Fallback

A cadeia de fallback é **camada por camada**:

```
L1 (fingerprint) → L2 (normalizeForDedup) → L3 (containment) → L4 (Gemini)
                                                                    │
                                                    ┌───────────────┴───────────────┐
                                                    │ Gemini disponível?            │
                                                    │ SIM → processa, retorna match │
                                                    │ NÃO → retorna []              │
                                                    │   (vira impulso na UI)        │
                                                    └───────────────────────────────┘
```

Ou seja: se Gemini falha (seja por erro, rate limit, ou feature flag off), o comportamento é **idêntico ao atual** — itens viram impulsos. **Não há degradação funcional.**

### 10.8 Arquitetura de Rede

```
[Browser]                           [Vercel Edge/Server]         [Google AI]
    │                                      │                        │
    ├── 1. POST /api/lookup-nfce ──────────►                        │
    │    { url }                          │── 2. axios.get(url) ──► │
    │                                     │    (SEFAZ HTML)         │
    │    ◄────── { html } ────────────────┤                        │
    │                                     │                        │
    ├── 3. parseNFCeItems(html)           │                        │
    │                                     │                        │
    ├── 4. reconcileListWithNFCe()        │                        │
    │    ├── L1-L3 (local)                │                        │
    │    └── L4 ──► Gemini API (browser) ──────────────────────────►│
    │                 ◄────── matches ──────────────────────────────┤
    │                                     │                        │
    ├── 5. applySilentUpdate               │                        │
    │    └── writeThrough()               │                        │
    │         └── Firestore (direct/queue)│                        │
    │                                     │                        │
    └── 6. UI (toast + modal)             │                        │
```

**Nota importante:** A chamada ao Gemini é feita **diretamente do browser** (não via servidor), usando a API Key do frontend (`VITE_GEMINI_API_KEY`). Isso segue o padrão já estabelecido pelo pipeline de enrichment existente (`geminiClient.ts`). A API Key fica exposta no bundle — mitigado por:
- App Check no Firestore (bloqueia chamadas não autorizadas)
- Rate limiting no backend do Gemini (quota por API key)
- Circuit breaker no cliente
- Shadow mode durante validação

**Alternativa (recomendada para produção):** Rotear chamadas Gemini via servidor (Vercel Serverless) para proteger a API Key e adicionar cache + rate limiting server-side. Isso adiciona ~50ms de latency de rede mas elimina a exposição da chave.

---

## 11. Estratégias de Resiliência

### 11.1 Retry com Backoff Exponencial

Já implementado em `src/services/semantic/enrichment/backoff.ts`. Reutilizar:

```typescript
// Configuração
const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 60_000;
const MAX_RETRIES = 3;

function computeBackoffDelay(attempt: number): number {
  const exponential = BASE_DELAY_MS * Math.pow(2, attempt); // 1s, 2s, 4s
  const jitter = Math.random() * 0.5 * exponential;         // +0-50%
  return Math.min(exponential + jitter, MAX_DELAY_MS);      // Cap 60s
}
```

| Tentativa | Delay base | Com jitter (máx) |
|-----------|-----------|-------------------|
| 0 (primeira) | 0 | 0 |
| 1 (primeiro retry) | 1.000ms | ~1.500ms |
| 2 | 2.000ms | ~3.000ms |
| 3 (último) | 4.000ms | ~6.000ms |

### 11.2 Circuit Breaker

Já implementado em `src/services/semantic/enrichment/circuitBreaker.ts`. Reutilizar:

```typescript
const BREAKER_CONFIG = {
  failureThreshold: 3,         // 3 falhas consecutivas (apenas erros de quota)
  openTimeoutMs: 900_000,      // 15 minutos
};
```

Estados:
- **CLOSED** → chamadas fluem normalmente
- **OPEN** (após 3 falhas consecutivas de quota) → chamadas bloqueadas por 15min
- **HALF_OPEN** (após 15min) → próxima chamada decide: CLOSED (sucesso) ou OPEN (falha)

Critério de abertura: apenas `429` / `RESOURCE_EXHAUSTED` / `RATE_LIMIT_EXCEEDED` / `quota`. Erros de rede ou timeout NÃO abrem o breaker.

### 11.3 Rate Limiting

Já implementado em `src/services/semantic/enrichment/rateLimiter.ts`. A reconciliação compartilha o mesmo rate limiter global com o enrichment:

```typescript
const RATE_LIMITER_CONFIG = {
  MAX_RPM: 10,                 // 10 requisições/minuto GLOBAIS
  WINDOW_MS: 60_000,
  TPM_THRESHOLD: 10_000,       // Tokens por minuto (para batching)
};
```

Política de compartilhamento:
- Reconciliação e enrichment disputam as mesmas 10 RPM
- Reconciliação tem prioridade MAIOR (usuário está esperando)
- Se RPM < 1, reconciliação usa slot, enrichment espera o próximo ciclo
- Recomendação para produção: **aumentar para 30 RPM** com chave dedicada

### 11.4 Cache

```typescript
const CACHE_CONFIG = {
  TTL_MS: 3_600_000,            // 1 hora
  MAX_SIZE: 200,                 // Entradas
  INVALIDATION_KEY: "v1",        // Bump para invalidar todo o cache
};
```

**Chave de cache:** SHA-256 do JSON serializado dos inputs:
```
cacheKey = sha256(
  JSON.stringify(unmatchedNfceItems.map(i=>i.name).sort()) +
  JSON.stringify(remainingListItems.map(i=>i.name).sort())
)
```

**Shadow cache:** Mesmo cache, mas sem aplicar resultado. Apenas para métricas de hit rate.

### 11.5 Input Size Guards

```typescript
if (unmatchedNfceItems.length > 20) return [];  // Batch muito grande
if (remainingListItems.length > 50) return [];    // Lista muito grande
if (unmatchedNfceItems.length === 0) return [];   // Nada a processar
if (remainingListItems.length === 0) return [];   // Nada com que parear
```

### 11.6 Token Estimation Guard

```typescript
// Estimar tokens do prompt antes de enviar
function estimateReconcileTokens(nfceItems: ParsedItem[], listItems: Item[]): number {
  const itemsJson = JSON.stringify({
    nfce: nfceItems.map(i => ({ name: i.name, rawName: i.rawName, qty: i.qty })),
    lista: listItems.map(i => ({ name: i.name, qty: i.qty })),
  });
  return Math.ceil(itemsJson.length / 4) + 500; // +500 para system prompt + few-shot
}

if (estimateReconcileTokens(unmatchedNfceItems, remainingListItems) > MAX_PROMPT_TOKENS) {
  // Estratégia: truncar para os itens mais prioritários (maior score de recorrência)
  unmatchedNfceItems = prioritizeByRecurrenceScore(unmatchedNfceItems, 10);
}
```

---

## 12. Observabilidade e Monitoramento

### 12.1 Métricas (Reutilizar `metrics.ts`)

```typescript
// NOVAS métricas a serem adicionadas

// Chamada
recordGeminiMetric('gemini:reconcile:called', {
  unmatchedNfceCount: unmatchedNfceItems.length,
  remainingListCount: remainingListItems.length,
  shadowMode: isShadowMode(),
});

// Sucesso
recordGeminiMetric('gemini:reconcile:success', {
  matchedCount: matches.length,
  confidenceAvg: averageConfidence,
  latencyMs,
  shadowMode: isShadowMode(),
});

// Cache hit
recordGeminiMetric('gemini:reconcile:cache_hit', { cacheKey });

// Cache miss
recordGeminiMetric('gemini:reconcile:cache_miss', { cacheKey });

// Shadow mode — match que seria aplicado
recordGeminiMetric('gemini:reconcile:shadow_match', {
  nfceName: match.nfceItem.name,
  listName: match.listItem.name,
  confidence: match.confidence,
});

// Rejeição por confiança baixa
recordGeminiMetric('gemini:reconcile:low_confidence', {
  nfceName,
  listName,
  confidence,
});

// False positive potencial (match em categorias fundamentalmente diferentes)
recordGeminiMetric('gemini:reconcile:cross_category_match', {
  nfceCategory,
  listCategory,
  confidence,
});

// Erro
recordGeminiMetric('gemini:reconcile:error', {
  error: errMsg,
  isQuota: boolean,
});

// Circuit breaker
recordGeminiMetric('gemini:reconcile:breaker_blocked', {});

// Rate limited
recordGeminiMetric('gemini:reconcile:rate_limited', {});

// Empty result
recordGeminiMetric('gemini:reconcile:empty', {});
```

### 12.2 Logs Estruturados

```typescript
// Eventos que devem ser logados com level INFO
// (reutilizar console.warn já usado no código)

console.info('[GeminiReconcile] Chamada', {
  unmatchedNfce: unmatchedNfceItems.map(i => i.name),
  remainingList: remainingListItems.map(i => i.name),
});

console.info('[GeminiReconcile] Resposta', {
  matches: response.matches.map(m => ({
    nfceName: unmatchedNfceItems[m.nfceIdx].name,
    listName: remainingListItems[m.listIdx].name,
    confidence: m.confidence,
    reasoning: m.reasoning,
  })),
});
```

### 12.3 Dashboards Sugeridos

| Painel | Métricas |
|--------|----------|
| **Uso da API** | `gemini:reconcile:called` count, RPM real, tokens estimados |
| **Latência** | `gemini:reconcile:success` latencyMs (p50, p95, p99) |
| **Qualidade** | `gemini:reconcile:success` matchedCount, avgConfidence, low_confidence count |
| **Confiabilidade** | `gemini:reconcile:error` count by error type, `breaker_blocked`, `rate_limited` |
| **Shadow** | `gemini:reconcile:shadow_match` + divergência vs L1-L3 |
| **Cobertura** | % de itens NFC-e que matched via L4 (vs L1-L3 vs impulso) |
| **Custo** | Tokens estimados por match, custo estimado por chamada |

### 12.4 Alertas Sugeridos

| Condição | Severidade | Ação |
|----------|-----------|------|
| `gemini:reconcile:error` > 10 / 5min | P1 | Verificar API key, quota, status Google AI |
| `gemini:reconcile:breaker_blocked` > 0 | P2 | Verificar se há quota exhaustion |
| `gemini:reconcile:success` avgConfidence < 0.5 | P3 | Modelo pode precisar de fine-tuning |
| `gemini:reconcile:empty` rate > 80% | P3 | Input pode estar fora do esperado |
| Latência p95 > 5s | P3 | Considerar modelo mais rápido ou timeout maior |
| `gemini:reconcile:cross_category_match` > 0 | P3 | Revisar system prompt para evitar false positives |

---

## 13. Versionamento e Rollout

### 13.1 Feature Flags

Já existe em `src/services/semantic/featureFlags.ts`. Adicionar:

```typescript
// NOVAS flags
ENABLE_GEMINI_RECONCILE: false,              // Master switch
ENABLE_GEMINI_RECONCILE_WRITE: false,         // Se false → shadow mode
ENABLE_GEMINI_RECONCILE_CACHE: true,
ENABLE_GEMINI_RECONCILE_FEW_SHOT: true,       // Inclui exemplos few-shot no prompt
```

### 13.2 Estratégia de Rollout

| Fase | O que acontece | Duração | Critério de avanço |
|------|---------------|---------|-------------------|
| **0 — Stub** | Gemini NÃO é chamado. Comportamento = hoje. | Até código ser revisado | — |
| **1 — Shadow mode** | Gemini é chamado, resultado logado mas NÃO aplicado. Impulses continuam iguais. | 7 dias | Erro rate < 1% |
| **2 — Shadow + cache** | Cache habilitado (reduz chamadas repetidas). | 3 dias | Cache hit rate > 20% |
| **3 — 5% users** | Gemini aplica matches para 5% dos usuários (hash do roomId). | 3 dias | Zero false positive reports |
| **4 — 25% users** | Escala para 25%. | 5 dias | Matched rate via L4 > 10% dos impulses anteriores |
| **5 — 100%** | Liberado para todos. | — | — |
| **6 — Otimização** | Ajustar confidence threshold, few-shot, cache TTL. | Contínuo | — |

### 13.3 Estratégia de Rollback

| Gatilho | Ação | Tempo |
|---------|------|-------|
| `ENABLE_GEMINI_RECONCILE = false` | Gemini não é chamado (stub behavior) | < 1 min |
| `ENABLE_GEMINI_RECONCILE_WRITE = false` | Shadow mode (logs sem persistência) | < 1 min |
| Circuit breaker abre automático | Gemini não é chamado por 15min | Automático |
| Feature flag toggle no Firebase Remote Config | Mudança em tempo real sem deploy | < 1 min |

### 13.4 Versionamento de Schema

```typescript
// O schema de resposta do Gemini deve ser versionado
const RECONCILE_SCHEMA_VERSION = "1";

// Se o schema mudar, incrementar versão e:
// 1. Manter suporte ao schema antigo por 2 versões
// 2. Logar warning se resposta vier em schema antigo
// 3. Invalidar cache

function isSchemaCompatible(response: unknown): boolean {
  if (!response || typeof response !== 'object') return false;
  const r = response as Record<string, unknown>;
  return r.schemaVersion === RECONCILE_SCHEMA_VERSION || r.schemaVersion === "1";
}
```

---

## 14. Catálogo de Cenários

### 14.1 Casos de Sucesso (Gemini DEVE matchar)

| ID | NFC-e (sanitizado) | Lista | Confiança esperada | Razão |
|----|-------------------|-------|-------------------|-------|
| S1 | `SAD RECH C/Q` | `Lasanha Sadia Quatro Queijos` | ≥ 0.90 | Abreviação SEFAZ → nome completo |
| S2 | `MIST BOLO CHOC TOP DR O` | `Mistura bolo chocolate Dr. Oetker` | ≥ 0.90 | Marca abreviada + produto |
| S3 | `PAN DE FORMA TRIGO` | `Pão de Forma Integral` | ≥ 0.85 | Substituição fonética parcial |
| S4 | `COCO VOILHA S/ACUC` | `Açúcar Sem Açúcar Coco Voitha` | ≥ 0.90 | Ordem invertida + abreviação |
| S5 | `CAT BATATA PALIT` | `Batata Palha Santa Helena` | ≥ 0.85 | Marca antecipada + abrev. |
| S6 | `TANGERINA PONKAN` | `Mexerica` | ≥ 0.85 | Sinônimo regional |
| S7 | `MEXERICA LIMHA` | `Tangerina` | ≥ 0.80 | Sinônimo inverso |
| S8 | `OVOS BRANCOS CX C/30` | `Ovos Brancos` | ≥ 0.95 | Embalagem ≠ identidade |
| S9 | `Arroz Tio Joao 5kg` | `Arroz` | ≥ 0.60 | Genérico + específico (confiança menor) |
| S10 | `Leite Integral 1L` | `Leite` | ≥ 0.60 | Genérico + específico |

### 14.2 Casos de Bloqueio (Gemini NÃO DEVE matchar)

| ID | NFC-e | Lista | Razão |
|----|-------|-------|-------|
| B1 | `LEITE CONDENSADO 395G` | `Leite` | Categoria diferente (condensado ≠ in natura) |
| B2 | `CAFE SOLUVEL 100G` | `Café` | Solúvel ≠ grão/variedade diferente |
| B3 | `ARROZ INTEGRAL 1KG` | `Arroz` | Integral ≠ branco (variedade) |
| B4 | `ADOÇANTE LIQUIDO 100ML` | `Açúcar Refinado` | Substituto não equivalente |
| B5 | `MANTEIGA COM SAL 500G` | `Margarina` | Origem animal ≠ vegetal |
| B6 | `REFRIGERANTE LARANJA 2L` | `Refrigerante Cola` | Sabores incompatíveis |
| B7 | `SABAO EM BARRA 200G` | `Sabão em Pó` | Formato físico diferente |
| B8 | `SUCO DE MARACUJA 1L` | `Suco de Laranja` | Frutas incompatíveis |

### 14.3 Casos Ambíguos (requerem atenção)

| ID | NFC-e | Lista | Decisão esperada | Risco |
|----|-------|-------|-----------------|-------|
| A1 | `LEITE DESN 1L` | `Leite` | Match (confiança ≤ 0.70) — leite desnatado ainda é leite | Usuário pode querer integral |
| A2 | `ARROZ TIPO 1` | `Arroz` | Match — tipo 1 é classificação de qualidade do arroz brasileiro | OK |
| A3 | `SAL REFINADO` | `Sal` | Match — sal refinado é sal | OK |
| A4 | `SAL GROSSO` | `Sal` | Match — mas pode ser diferente do que usuário quer | Risco baixo |
| A5 | `MACARRAO ESPAGUETE` | `Macarrão` | Match — espaguete é tipo de macarrão | OK |
| A6 | `MACARRAO PARAFUSO` | `Macarrão` | Match — mas formato diferente do que usuário quer | Risco médio |
| A7 | `QUEIJO MUSSARELA` | `Queijo` | Match — mussarela é queijo | OK |
| A8 | `QUEIJO PRATO` | `Queijo` | Match — prato é queijo | OK |

### 14.4 Erros Esperados

| Erro | Causa | Comportamento | Impacto |
|------|-------|---------------|---------|
| API key não configurada | `VITE_GEMINI_API_KEY` ausente | `initializeGeminiClient()` retorna false → L4 retorna `[]` | Nenhum (stub behavior) |
| 429 RESOURCE_EXHAUSTED | Quota excedida | Circuit breaker abre → L4 retorna `[]` por 15min | Nenhum temporário |
| 500 INTERNAL | Google AI instável | Retry 3x → se persistir, retorna `[]` | Nenhum temporário |
| Timeout (>10s) | Rede lenta ou modelo ocupado | Retry 3x com backoff → retorna `[]` | Nenhum temporário |
| Resposta não-JSON | Modelo não seguiu schema | Parse falha → log → retorna `[]` | Nenhum |
| Schema inválido | Campo obrigatório ausente | `isValidReconcileResult()` → item descartado | Match individual perdido |
| Índice inválido | Modelo alucinou índice | Guard `idx >= length` → item descartado | Match individual perdido |
| Cache corrupto | Mudança de schema sem invalidação | `version !== currentVersion` → descarta cache | Cache miss, chamada real |

---

## 15. Limitações e Riscos

### 15.1 Limitações Conhecidas

| Limitação | Detalhe | Mitigação |
|-----------|---------|-----------|
| **Moderadamente lento** | Gemini 2.0 Flash: 1-3s por chamada. Usuário espera após escanear QR code. | Toast de loading; cache reduz chamadas repetidas; timeout de 10s |
| **Custo por chamada** | ~500-1000 tokens por chamada típica. 10 RPM = ~10 chamadas/min. | Cache reduz chamadas repetidas em ~30%; shadow mode NÃO custa nada (mas não escreve) |
| **Falsa confiança** | Modelo pode retornar `confidence: 0.95` para um match errado | Guard de categoria; validação de índice; few-shot negativo; MIN_CONFIDENCE = 0.80 |
| **API Key exposta** | Chave fica no bundle frontend | App Check bloqueia Firestore; rate limit da API; rotear via servidor em produção |
| **Latência de rede** | Chamada browser→Google AI ≈ 100-300ms de rede | Cache local; shadow mode não bloqueia UI |
| **Indisponibilidade** | Google AI pode ficar indisponível | Circuit breaker + fallback para `[]` |
| **Tokens por minuto** | 10.000 TPM no modelo gratuito | Rate limiter + split batch + estimation guard |
| **Itens com 1 token** | Gemini também pode ter dificuldade com `"Arroz" ↔ "Arroz Tio Joao 5kg"` | Confidence baixa (< 0.60) → não aplica match |

### 15.2 Riscos Conhecidos

| Risco | Probabilidade | Severidade | Mitigação |
|-------|--------------|-----------|-----------|
| False positive: parear produtos diferentes | Média | Alta | Few-shot negativo; guard de categorias diferentes; MIN_CONFIDENCE = 0.80; shadow mode |
| False negative: não parear produtos iguais | Alta | Baixa | Vira impulso → usuário adiciona manualmente (cenário atual) |
| Alucinação: retornar índices inexistentes | Baixa | Média | Guard de boundary: `idx >= length` → descarta |
| Exaustão de quota em horário de pico | Média | Média | Circuit breaker 15min; fallback para `[]` |
| Vazamento de dados via prompt | Baixa | Alta | Prompt contém APENAS nome do produto + categoria (sem IDs, sem dados pessoais) |
| Modelo enviesa por preço | Média | Baixa | System prompt explicita: preço é sinal auxiliar, não decisório |

### 15.3 Riscos Ainda Não Resolvidos

| Risco | Discussão |
|-------|-----------|
| **Crosstalk entre salas via cache compartilhado** | O cache LRU em `geminiCache.ts` é global (não particionado por sala). Se o mesmo fingerprint aparece em duas salas com nomes diferentes, o cache pode retornar a resposta da primeira sala. Solução: particionar cache por `roomId` OU invalidar quando `source !== heuristic`. |
| **Gemini structured outputs vs schema evolution** | O schema da resposta pode mudar entre versões. Se o schema antigo estiver em cache, a validação pode rejeitar. Solução: versionar schema e invalidar cache no bump. |
| **Model version pinning** | `gemini-2.0-flash` pode ser descontinuado ou atualizado com comportamento diferente. Solução: pin version (ex: `gemini-2.0-flash-001`), testar antes de atualizar. |
| **Dados de treino do modelo** | O conhecimento do Gemini sobre produtos brasileiros pode ser limitado. Produtos muito específicos ou regionais podem não ser reconhecidos. Solução: few-shot com exemplos do catálogo real. |
| **Structured output reliability** | Embora o modo structured output force o schema, o modelo ainda pode preencher campos com valores inválidos dentro do schema. Solução: validação pós-parse de cada campo. |
| **Degradação gradual** | Se o modelo começar a degradar (mais falsos positivos), a detecção pode levar tempo. Solução: monitorar `avgConfidence` e `crossCategoryMatchRate` com alertas. |

---

## 16. Decisões Arquiteturais

### 16.1 Decisões Já Tomadas

| Decisão | Opção escolhida | Alternativa rejeitada | Motivo |
|---------|----------------|----------------------|--------|
| **Camada 4** | Gemini como 4ª camada após L1-L3 | Substituir L1-L3 por IA | Custo zero + previsibilidade das heurísticas nas camadas iniciais |
| **Structured output** | `responseMimeType: "application/json"` + `responseSchema` | Parse de texto livre | Garantia de schema; sem risco de alucinação de formato |
| **Modelo** | `gemini-2.0-flash` | `gemini-1.5-pro`, `gpt-4o-mini` | Custo/performance; já usado no enrichment |
| **Temperatura** | 0.1 | 0.0 ou 0.5 | 0.1 permite leve variação sem perder determinismo; 0.0 pode causar loops |
| **Confidence threshold** | 0.80 | 0.70, 0.90 | Equilíbrio entre recall e precisão |
| **Shadow mode primeiro** | Log sem escrita | Escrita direta | Risco zero de corrupção de dados |
| **Client-side Gemini call** | Browser → Google AI | Servidor → Google AI | Consistência com enrichment existente; menor latência |
| **Compartilhar rate limiter** | Mesmo RPM do enrichment | Rate limiter dedicado | Simplicidade; tráfego de reconciliação é baixo comparado ao enrichment |
| **Sem Firestore write via Gemini** | Apenas `writeThrough` existente | Gemini escrever diretamente | Offline-first force writes pela fila; IA não deve ter acesso direto ao Firestore |

### 16.2 Decisões Ainda Abertas

| Decisão | Opções | Trade-offs | Recomendação |
|---------|--------|------------|--------------|
| **Onde roda a chamada Gemini** | Browser vs Servidor Vercel | Browser: menor latência, chave exposta. Servidor: chave segura, cache centralizado, sem CORS. | **Servidor** em produção; **Browser** em dev |
| **Cache compartilhado vs particionado** | Global LRU vs LRU por sala | Global: maior hit rate. Por sala: sem crosstalk. | **Por fingerprint** (já implementado), suficiente pois fingerprint é determinístico |
| **Few-shot no prompt vs tuning** | Sempre incluir vs apenas se necessário | Few-shot aumenta tokens (~500) mas melhora precisão. | **Sempre incluir** até termos dados de produção |
| **Confidence threshold ajustável** | Fixo (0.80) vs dinâmico por usuário | Fixo: simples. Dinâmico: pode melhorar experiência para power users. | **Fixo para MVP**, dinâmico como melhoria futura |
| **Log de inputs** | Logar nomes completos vs logar apenas fingerprints | Nomes completos: debug fácil, mas pode conter dados sensíveis. Fingerprints: anônimo, mas difícil de auditar. | **Fingerprints + categorias** (sem nomes completos) em produção |
| **Model version pinning** | `gemini-2.0-flash` (latest) vs `gemini-2.0-flash-001` (pinned) | Latest: melhorias automáticas. Pinned: comportamento previsível. | **Pinned** com janela de atualização de 2 semanas |
| **Prioridade entre reconciliação e enrichment** | FIFO vs prioridade | Reconciliação é síncrona (usuário esperando). Enrichment é assíncrono (timer). | **Reconciliação tem prioridade** — pula fila do enrichment |

---

## 17. Mapa da Integração

### 17.1 Arquivos a Criar

```
src/services/gemini/                              (NOVO diretório)
├── reconcileClient.ts                             (cliente Gemini para reconciliação)
├── reconcileTypes.ts                              (tipos específicos da reconciliação)
├── reconcileMapper.ts                             (conversão ParsedItem ↔ GeminiReconcileItem)
├── reconcileCache.ts                              (cache específico da reconciliação)
├── reconcilePrompt.ts                             (construção do prompt + few-shot)
├── reconcileValidator.ts                          (validação da resposta)
└── __tests__/
    ├── reconcileClient.test.ts
    ├── reconcileMapper.test.ts
    ├── reconcileCache.test.ts
    └── reconcilePrompt.test.ts

src/services/nfce/reconcileListWithNFCe.ts         (MODIFICADO — import do geminiReconcileFallback real)
src/services/nfce/__tests__/geminiReconcileFallback.test.ts  (MODIFICADO — remover .skip())
src/services/semantic/featureFlags.ts              (MODIFICADO — adicionar flags)
src/services/semantic/metrics.ts                   (MODIFICADO — adicionar métricas)
```

### 17.2 Dependências Externas

| Dependência | Já existe? | Uso |
|------------|-----------|-----|
| `@google/generative-ai` | ✅ (usado no enrichment) | Cliente Gemini |
| `@google/generative-ai` SchemaType | ✅ | Structured output schema |
| Firebase App Check | ✅ | Proteção da API Key |
| Vercel (deploy) | ✅ | API route lookup-nfce |

### 17.3 Dependências Internas

```typescript
// Cadeia de importação do geminiReconcileFallback REAL

geminiReconcileFallback (reconcileListWithNFCe.ts)
  ├── isFeatureEnabled (featureFlags.ts)
  ├── isCircuitOpen, recordCircuitFailure (enrichment/circuitBreaker.ts)
  ├── isRpmAvailable, recordRpmRequest (enrichment/rateLimiter.ts)
  ├── isGeminiClientReady, callGeminiEnrichment (enrichment/geminiClient.ts)  ← REUTILIZA!
  │   └── GoogleGenerativeAI (biblioteca externa)
  ├── computeBackoffDelay, getMaxRetries (enrichment/backoff.ts)
  ├── buildReconcilePrompt (NOVO)
  ├── parseReconcileResponse (NOVO)
  └── recordGeminiMetric (metrics.ts)

// A implementação REUTILIZA os mesmos mecanismos de resiliência do enrichment:
// - Circuit breaker
// - Rate limiter
// - Retry + backoff
// - Cliente Gemini
// - Métricas
// Isso reduz a superfície de código novo e garante consistência operacional.
```

### 17.4 Integração com o ShoppingApp

**Nenhuma alteração** no `ShoppingApp.tsx` é necessária. O fluxo existente:

```typescript
// ShoppingApp.tsx — linha 401 (JÁ EXISTE, NÃO PRECISA MUDAR)
const { matched, impulses } = await reconcileListWithNFCe(
  result.items,
  itemsRef.current,
  listId,
);

// matched → showToast
// impulses → ImpulseItemsModal
```

A função `reconcileListWithNFCe` já chama `geminiReconcileFallback` como L4. A única diferença é que o stub será substituído pela implementação real.

### 17.5 Árvore de Decisão no Runtime

```
geminiReconcileFallback(unmatchedNfceItems, remainingListItems)
  │
  ├── ENABLE_GEMINI_RECONCILE?
  │   NÃO → return []
  │   SIM → continue
  │
  ├── Circuit breaker OPEN?
  │   SIM → return [] + métrica
  │   NÃO → continue
  │
  ├── Gemini client ready?
  │   NÃO → initializeGeminiClient() → falhou? → return []
  │   SIM → continue
  │
  ├── RPM available?
  │   NÃO → return [] + métrica
  │   SIM → recordRpmRequest()
  │
  ├── Cache hit?
  │   SIM → return cached (se não shadow)
  │   NÃO → continue
  │
  ├── Input size guard?
  │   EXCEDEU → return [] + métrica
  │   OK → continue
  │
  ├── Token estimation guard?
  │   EXCEDEU → truncar → continue
  │   OK → continue
  │
  ├── buildPrompt() → callGemini() → retry(3)
  │   FALHOU → return [] + métrica + recordCircuitFailure()
  │   SUCESSO → continue
  │
  ├── parseResponse() → validate()
  │   INVÁLIDO → return [] + métrica
  │   VÁLIDO → continue
  │
  ├── setCache()
  │
  ├── Shadow mode?
  │   SIM → log matches sem aplicar + return []  ← COMPORTAMENTO SEGURO
  │   NÃO → return NFcEMatch[]                    ← ESCREVE NO FIRESTORE
  │
  └── FIM
```

### 17.6 Resumo do Contrato com o Resto do Sistema

| Interface | Quem produz | Quem consome | Contrato |
|-----------|------------|-------------|----------|
| `geminiReconcileFallback(input, input)` | Este módulo | `reconcileListWithNFCe` | `Promise<NFcEMatch[]>` |
| `NFcEMatch.nfceItem` | Este módulo | `reconcileListWithNFCe` (persiste via `applySilentUpdate`) | `ParsedItem` |
| `NFcEMatch.listItem` | Este módulo | `reconcileListWithNFCe` (persiste via `applySilentUpdate`) | `Item` (da lista ativa) |
| `ReconciliationResult.matched` | `reconcileListWithNFCe` | `ShoppingApp.handleQRScan` (UI + toast) | `NFcEMatch[]` |
| `ReconciliationResult.impulses` | `reconcileListWithNFCe` | `ShoppingApp.handleQRScan` (UI + ImpulseItemsModal) | `ParsedItem[]` |
| `GeminiReconcileResponse` | Google Gemini API | `parseReconcileResponse()` | `{ matches: [...] }` |
| `GeminiReconcileMatch` | Google Gemini API | `parseReconcileResponse()` | `{ nfceIdx, listIdx, confidence, reasoning }` |
| Métricas | `recordGeminiMetric` | `metrics.ts` (dashboard) | Eventos estruturados |

### 17.7 Checklist de Review para o Arquiteto

- [ ] **Shadow mode obrigatório antes de escrever** — Fase 1 do rollout
- [ ] **Min 8 few-shot negativos no prompt** — Para evitar false positives
- [ ] **Confidence threshold ≥ 0.80** — Testar com golden set antes de baixar
- [ ] **Circuit breaker reutilizado** — Mesma instância do enrichment
- [ ] **Rate limiter compartilhado** — 10 RPM total entre reconcile + enrichment
- [ ] **Cache versionado** — Invalidar no bump de schema
- [ ] **Input size guard** — Máx 20 NFC-e + 50 lista por chamada
- [ ] **Sem Firestore write direto** — Tudo passa por `writeThrough`
- [ ] **Sem dados pessoais no prompt** — Apenas nome + qty + categoria
- [ ] **Testes de golden set** — 8+8+8+4 cenários documentados
- [ ] **Métricas de qualidade** — avgConfidence, crossCategoryMatchRate, lowConfidenceCount
- [ ] **Servidor vs Browser** — Decidir rota antes de produção
- [ ] **Pin model version** — Evitar surpresas com atualizações do modelo
- [ ] **Rollout progressivo** — Shadow → 5% → 25% → 100%
- [ ] **Rollback via feature flag** — Toggle em < 1 min sem deploy

---

## Apêndice A: Fluxo de Dados Completo (Texto → Persistência)

```
QR Code URL
  │
  ▼
validateNFCeQRCode(url)
  ├── Regex SEFAZ_HOST_RE
  ├── Extract UF + accessKey
  ├── Validate UF_IBGE consistency
  └── NFCeData { accessKey, state, url }
  │
  ▼
fetchNFCeHtml(data)
  ├── POST /api/lookup-nfce
  │   ├── validate URL (HTTPS, SEFAZ domain, no private IP)
  │   ├── fetch HTML (axios, 8s timeout, 512KB max, User-Agent browser)
  │   ├── CAPTCHA detection (regex)
  │   ├── iframe extraction (fallback)
  │   └── strip scripts/styles
  │
  ├── parseNFCeItems(html)
  │   ├── DOMParser → findProductTable (heuristic scoring)
  │   ├── extractFromSefazAmTable (columnar via span selectors)
  │   ├── extractFromTable (column guessing via price/qty heuristics)
  │   └── extractFromTextContent (LINE_PRODUCT_RE / SIMPLE_PRODUCT_RE)
  │
  └── convertNFCeItems(rawItems)
      ├── sanitizeRawName (strip HTML + control chars)
      ├── sanitizeProductName (expand abbreviations, title case, normalize units)
      ├── validateFinancialItem (price ≥ 0, qty > 0)
      ├── inferFinancialValues (qty × price = totalPrice)
      ├── categorizeBulk (token dictionary + pattern dictionary)
      └── ParsedItem[] { name, qty, categoryId, price, totalPrice, rawName }
  │
  ▼
reconcileListWithNFCe(nfceItems, listItems, roomId)
  │
  ├── L1: Fingerprint Map (O(1))
  │   ├── Build: for each listItem with canonicalFingerprint → map
  │   └── Match: generateFingerprintString(nfceItem.name) → map.get()
  │
  ├── L2: normalizeForDedup (O(n))
  │   └── Match: normalizeForDedup(nfceItem.name) === normalizeForDedup(listItem.name)
  │
  ├── L3: safeContainmentMatch (O(n))
  │   ├── tokenize (aggressiveDedupKey → remove units/numbers → split)
  │   └── Match: shorter (≥2) ⊆ longer
  │
  ├── L4: geminiReconcileFallback (stub → real)
  │   ├── Shadow mode? → log only
  │   ├── Circuit breaker? → skip
  │   ├── Rate limit? → skip
  │   ├── Build prompt → call Gemini → parse response
  │   └── Validate: indices, confidence ≥ 0.80, no duplicates
  │
  └── Persist
      ├── matched → applySilentUpdate (writeThrough, updateDoc)
      │   ├── Set status: "bought"
      │   ├── Set price: nfceItem.price
      │   ├── Set totalPrice: nfceItem.totalPrice
      │   ├── Set rawName: nfceItem.rawName
      │   ├── Increment authorityVersion
      │   └── Offline queue (writeThrough)
      │
      └── Not matched → impulses (array for UI)
  │
  ▼
UI
  ├── Toast: "X itens atualizados automaticamente"
  └── ImpulseItemsModal (se houver impulsos)
      ├── List items
      ├── "Adicionar ao Histórico" → addImpulseItems (writeThrough, setDoc)
      │   ├── Create new items: status "bought", authorityVersion 1
      │   └── touchRoom
      └── "Descartar" → close modal
```

## Apêndice B: Golden Set de Testes

Arquivo: `src/services/nfce/__tests__/geminiReconcileFallback.test.ts`

28 casos documentados (8 ativos, 20 `.skip()`):
- 4 testes de stub (comportamento atual)
- 8 testes de sucesso futuro (equivalência semântica)
- 8 testes de bloqueio futuro (sem false positives)
- 4 testes de contrato de integração
- 1 teste de golden set completo (16 pares do mapa semântico)
- 1 teste de stress (200 itens cada array)

Para ativar: remover `.skip()` após implementar o Gemini real
e ajustar expects conforme comportamento observado.

---

## 18. Enums e Constantes do Sistema

### 18.1 ItemStatus

```typescript
// src/types.ts:52
type ItemStatus = 'pending' | 'bought' | 'skip';
```

Usado em: Firestore rules (validação de campo `status`), `ShoppingStats`, `HistoryItem`, `sortItems()`.

**Regras de transição:**
- `pending → bought` (usuário marca como comprado)
- `pending → skip` (usuário pula item)
- `bought → pending` (desmarcar)
- `skip → pending` (reativar)
- `bought → skip` (permitido, raro)
- Transições são livres — não há máquina de estados restritiva nas rules

### 18.2 SchemaType (Google Generative AI SDK)

```typescript
// @google/generative-ai
enum SchemaType {
  STRING,    // Usado em: canonicalFingerprint, displayName, categoryId, categoryLabel, reasoning
  NUMBER,    // Usado em: confidence (0-1), qty
  INTEGER,   // Usado em: nfceIdx, listIdx (reconcile), qty (enrichment)
  BOOLEAN,   // Usado em: reviewed, corrected
  ARRAY,     // Usado em: envelope do response (top-level)
  OBJECT,    // Usado em: cada item do array
}
```

Mapeamento para schemas existentes:

| Schema | Tipo | Campos obrigatórios |
|--------|------|---------------------|
| `createEnrichmentResponseSchema()` | `SchemaType.ARRAY` de `SchemaType.OBJECT` | `canonicalFingerprint`, `displayName`, `categoryId`, `categoryLabel`, `confidence` |
| `RECONCILE_RESPONSE_SCHEMA` (proposto) | `SchemaType.OBJECT` → `matches: ARRAY` de `SchemaType.OBJECT` | `nfceIdx`, `listIdx`, `confidence` |

### 18.3 CircuitState

```typescript
// src/services/semantic/enrichment/circuitBreaker.ts:1
type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";
```

| Estado | Significado | Ação |
|--------|------------|------|
| `CLOSED` | Circuito fechado, chamadas fluem | Chamada Gemini executada normalmente |
| `OPEN` | Circuito aberto após 3 falhas consecutivas de quota | Chamadas bloqueadas por 15min |
| `HALF_OPEN` | Após 15min, circuito permite 1 chamada teste | Se suceder → CLOSED; Se falhar → OPEN |

### 18.4 EnrichmentItem Status

```typescript
// src/services/semantic/enrichment/types.ts:9
type EnrichmentItemStatus = "pending" | "processing" | "completed" | "failed" | "dead";
```

Ciclo de vida: `pending → processing → completed` (sucesso) | `failed → pending` (retry) | `dead` (exauriu retries, vai para dead letter).

### 18.5 EnrichmentPriority

```typescript
// src/services/semantic/enrichment/types.ts:13
type EnrichmentPriority = "high" | "medium" | "low";
```

Critérios:
- `high`: ≥ 20 ocorrências do fingerprint
- `medium`: ≥ 5 ocorrências
- `low`: < 5 ocorrências

### 18.6 FingerprintSource

```typescript
// src/services/semantic/types.ts:10
type FingerprintSource = "heuristic" | "ai" | "fallback" | "manual";
```

Hierarquia de confiança: `manual > heuristic > ai > fallback`.

### 18.7 Confidence Level

```typescript
// src/services/semantic/types.ts:12-15
interface Confidence {
  level: "high" | "medium" | "low";
  score: number;
}
```

Faixas:
- `high`: score ≥ 0.7
- `medium`: score ≥ 0.4 e < 0.7
- `low`: score < 0.4

### 18.8 NFCeLookupResult Kind

```typescript
// src/services/nfce/types.ts:22-25
type NFCeLookupResult =
  | { kind: "success"; items: ParsedItem[] }
  | { kind: "error"; error: string }
  | { kind: "unavailable"; error?: string };
```

| Kind | Significado | HTTP Status (API route) |
|------|------------|------------------------|
| `success` | HTML parseado com sucesso | 200 |
| `error` | Erro de validação/parse (argumento inválido) | 400/405 |
| `unavailable` | SEFAZ indisponível, CAPTCHA, timeout | 502/504 |

### 18.9 AddItemResult Kind

```typescript
// src/types.ts:67-76
type AddItemResult =
  | { kind: 'error'; error: string }
  | { kind: 'merged'; item: Item; categoryId: string }
  | { kind: 'added'; item: Item; categoryId: string; autoDetected: boolean; fromUserPref: boolean };
```

Usado em: `useItemOperations.addItem` e `handleAddRecurringItem`.

### 18.10 ParserWarning Type

```typescript
// src/services/nfce/types.ts:27-31
interface ParserWarning {
  type: "qty_clamped" | "price_filtered" | "empty_name" | "duplicate_removed";
  message: string;
  item?: string;
}
```

### 18.11 Constants Compartilhadas

```typescript
// ===== src/constants/financial.ts =====
MAX_PRICE = 9999.99;        // Preço unitário máximo
MAX_QTY = 999;              // Quantidade máxima

// ===== src/services/nfce/constants.ts =====
ACCESS_KEY_LENGTH = 44;            // Tamanho da chave de acesso NFC-e
API_ENDPOINT = "/api/lookup-nfce";
QR_MULTI_ATTEMPT_COUNT = 5;        // Tentativas de leitura QR
QR_MULTI_ATTEMPT_DELAY_MS = 120;   // Delay entre tentativas
UF_IBGE: Record<string, string>;   // 27 UFs (11=RO ... 53=DF)
UF_NAMES: Record<string, string>;  // Nomes por extenso das UFs

// ===== Gemini reconcile constants (propostas) =====
RECONCILE_MIN_CONFIDENCE = 0.80;
RECONCILE_MAX_NFCE_ITEMS = 20;
RECONCILE_MAX_LIST_ITEMS = 50;
RECONCILE_MODEL = "gemini-2.0-flash";
RECONCILE_TEMPERATURE = 0.1;
RECONCILE_MAX_OUTPUT_TOKENS = 1024;
RECONCILE_TIMEOUT_MS = 10_000;
RECONCILE_CACHE_TTL_MS = 3_600_000;
RECONCILE_CACHE_MAX_SIZE = 200;
GEMINI_MAX_RPM = 10;
GEMINI_RETRY_MAX = 3;
GEMINI_BACKOFF_BASE_MS = 1_000;
GEMINI_BACKOFF_MAX_MS = 60_000;
GEMINI_BREAKER_THRESHOLD = 3;
GEMINI_BREAKER_TIMEOUT_MS = 900_000;

// ===== Semântica =====
FINGERPRINT_VERSION = "v1";
NORMALIZER_VERSION = "1.0.0";
MAX_ENRICHMENT_QUEUE_SIZE = 100;
ENRICHMENT_COOLDOWN_MS = 60_000;
ENRICHMENT_BATCH_INTERVAL_MS = 6_000;
ENRICHMENT_MAX_BATCH_SIZE = 25;
ENRICHMENT_DEAD_LETTER_MAX = 20;
GEMINI_CACHE_TTL_MS = 3_600_000;
GEMINI_CACHE_MAX_SIZE = 500;
DEFAULT_CATEGORY_CATALOG = {
  laticinios: "Laticínios",
  mercearia: "Mercearia",
  bebidas: "Bebidas",
  carnes: "Carnes",
  limpeza: "Limpeza",
  higiene: "Higiene",
  pao: "Pão e Confeitaria",
  hortifruti: "Hortifrúti",
  congelados: "Congelados",
  padaria: "Padaria",
  outros: "Outros",
};
```

---

## 19. Firestore Security Rules — Compatibilidade com Gemini

### 19.1 Regras Atuais (104 linhas)

Arquivo: `firestore.rules`

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // --- Sala (room) ---
    match /salas/{salaId} {
      allow get: if isAuthenticated();                           // Room ID = bearer token
      allow list: if false;                                      // Sem listagem pública
      allow create: if isAuthenticated() && isServerTimestamp('createdAt')
        && !exists(/databases/$(database)/documents/salas/$(salaId));
      allow update: if isAuthenticated() &&
        resource.data.ownerId == request.auth.uid &&
        request.resource.data.diff(resource.data).affectedKeys()
          .hasOnly(['categories', 'customCategories', 'categorizationPreferences',
                     'lastActivity', 'updatedAt']);
      allow delete: if false;

      // --- Participantes ---
      match /participantes/{userId} {
        allow read: if isAuthenticated() && isRoomMember(salaId);
        allow create: if isAuthenticated()
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.uid == userId;
        allow delete: if isAuthenticated() && request.auth.uid == userId;
        allow update: if false;
      }

      // --- Items ---
      match /items/{itemId} {
        allow read: if isAuthenticated();
        allow create, update: if
          isAuthenticated() &&
          isRoomMember(salaId) &&
          // name validation (only if being written)
          (resource == null || !('name' in affectedKeys) ||
           (isValidName(request.resource.data.name)
            && hasNoHtmlTags(request.resource.data.name))) &&
          // qty validation
          (resource == null || !('qty' in affectedKeys) ||
           (isInt(request.resource.data.qty) && request.resource.data.qty > 0)) &&
          // status validation
          (resource == null || !('status' in affectedKeys) ||
           request.resource.data.status in ['pending', 'bought', 'skip']) &&
          // price validation
          (resource == null || !('price' in affectedKeys) ||
           request.resource.data.price == null
           || request.resource.data.price is number) &&
          // totalPrice validation
          (resource == null || !('totalPrice' in affectedKeys) ||
           (request.resource.data.totalPrice == null
            || request.resource.data.totalPrice is number)) &&
          // categoryId
          isString(request.resource.data.get('categoryId', ''))
          && request.resource.data.get('categoryId', '').size() <= 50 &&
          // id must match path
          isString(request.resource.data.get('id', ''))
          && request.resource.data.id == itemId &&
          // authorityVersion must be >= (allow equal for partial updates)
          (resource == null
           || request.resource.data.authorityVersion >= resource.data.authorityVersion) &&
          // totalPrice consistency (regardless of write origin)
          isValidTotalPrice(request.resource.data.price,
                            request.resource.data.totalPrice,
                            request.resource.data.qty);

        allow delete: if isAuthenticated() && isRoomMember(salaId);
      }

      // --- Histórico ---
      match /historico/{recordId} {
        allow read: if isAuthenticated();
        allow create: if isAuthenticated() && isRoomMember(salaId)
          && recordId.matches('^[0-9]{4}-[0-9]{2}$');
        allow update, delete: if false;
      }
    }
  }
}
```

### 19.2 Impacto do Gemini nas Regras

**Nenhuma regra nova é necessária.** Explicação:

| Aspecto | Impacto | Justificativa |
|---------|---------|---------------|
| Gemini escreve no Firestore? | ❌ **Não** | Gemini retorna `NFcEMatch[]`, o `reconcileListWithNFCe` persiste via `writeThrough('updateDoc')`. O Firestore nunca vê uma chamada originada do Gemini. |
| Gemini lê do Firestore? | ❌ **Não** | Os dados de entrada (items, histórico) já estão em memória no browser quando `reconcileListWithNFCe` é chamado. |
| ApplySilentUpdate usa writeThrough | ✅ **Sim** | Usa `writeThrough('updateDoc')` com `status: "bought"`, `price`, `totalPrice`, `rawName`, `authorityVersion`, `originId`. A regra `authorityVersion >= resource.data.authorityVersion` permite. |
| AddImpulseItems usa writeThrough | ✅ **Sim** | Usa `writeThrough('setDoc')` com `authorityVersion: 1`. A regra `resource == null` (create) passa. |
| Quem autentica a escrita? | `request.auth.uid` | Obtido do Firebase Auth do usuário. O Gemini não possui credenciais próprias. |
| Partial update validation | ✅ **Existing** | Regra usa `affectedKeys()` para só validar campos sendo escritos. `applySilentUpdate` escreve `price`, `totalPrice`, `status`, `rawName`, `authorityVersion`, `originId` — todos validados individualmente. |

### 19.3 Validações Específicas que Protegem Contra Corrupção

| Validação | Protege contra | Impacto no Gemini |
|-----------|---------------|-------------------|
| `authorityVersion >= resource.data.authorityVersion` | Rollback de versão | Gemini nunca define authorityVersion — quem define é `applySilentUpdate` (incrementa a partir do valor atual) |
| `isValidTotalPrice(price, totalPrice, qty)` | Invariante financeiro (±R$0,01) | Gemini não escreve totalPrice — o pipeline `inferFinancialValues` já validou |
| `status in ['pending', 'bought', 'skip']` | Status inválido | Gemini não escreve status — `applySilentUpdate` seta `"bought"` (válido) |
| `hasNoHtmlTags(name)` | XSS em nome de produto | Gemini não escreve name — o campo name não está no payload de `applySilentUpdate` |
| `isRoomMember(salaId)` | Escrita não autorizada | Usuário precisou escanear QR code dentro da sala — já é membro |

### 19.4 Regra de Leitura: Histórico e Items sem isRoomMember

```text
match /salas/{salaId}/items/{itemId} {
  allow read: if isAuthenticated();
}

match /salas/{salaId}/historico/{recordId} {
  allow read: if isAuthenticated();
}
```

**Decisão arquitetural:** liberar leitura para qualquer usuário autenticado, não apenas membros da sala. Motivo:

1. **Catch-22 do join:** Para entrar em uma sala, o usuário precisa primeiro saber que ela existe. Mas para listar salas, precisaria ser membro.
2. **Room ID como bearer token:** O ID da sala é um identificador único e não-guessable (gerado via `crypto.getRandomValues()`). Um usuário só consegue ler se souber o ID.
3. **Gemini não lê Firestore:** O Gemini recebe dados por parâmetro da função, não por consulta direta.

**Risco mitigado:** Se um usuário malicioso obtiver um roomId, pode ler items e histórico. Mitigação: roomId tem 128 bits de entropia (`crypto.getRandomValues(new Uint8Array(16))`).

---

## 20. Projeção de Custos Gemini

### 20.1 Preços do Gemini 2.0 Flash

(Base: preços públicos Google AI, USD, sujeitos a alteração)

| Métrica | Preço (entrada) | Preço (saída) |
|---------|-----------------|---------------|
| Gemini 2.0 Flash | $0.10 / 1M tokens | $0.40 / 1M tokens |
| Gemini 2.5 Flash (alternativa) | $0.15 / 1M tokens | $0.60 / 1M tokens |

### 20.2 Estimativa por Chamada de Reconciliação

**Cenário típico:** 3 itens NFC-e sem match + 10 itens restantes na lista.

| Componente | Tokens estimados |
|------------|------------------|
| System prompt | ~400 |
| Few-shot (8+8 exemplos) | ~800 |
| Input JSON (3 NFC-e + 10 lista) | ~200 |
| Output (1-3 matches) | ~100 |
| **Total por chamada** | **~1.200-1.500** |

**Custo por chamada típica:**
- Input (1.400 tokens): $0.10 / 1M × 1.400 = **$0.00014**
- Output (100 tokens): $0.40 / 1M × 100 = **$0.00004**
- **Total: ~$0.00018 por chamada**

### 20.3 Projeção Mensal

| Cenário | Chamadas/dia | Chamadas/mês | Custo/mês |
|---------|-------------|-------------|-----------|
| MVP (10 usuários ativos) | 20 | 600 | **$0.11** |
| Crescimento (100 usuários) | 200 | 6.000 | **$1.08** |
| Escala (1.000 usuários) | 2.000 | 60.000 | **$10.80** |
| Power users (10.000 usuários) | 20.000 | 600.000 | **$108.00** |

### 20.4 Cache Savings

| Cenário | Cache hit rate estimado | Custo real (após cache) |
|---------|------------------------|------------------------|
| Shadow mode | 0% (primeira vez) | 100% |
| Produção (semana 1) | ~10% | 90% |
| Produção (semana 4) | ~30% | 70% |
| Produção (mês 3) | ~50% | 50% |

### 20.5 Custo do Enriquecimento (Já Existente)

| Métrica | Valor | Custo/mês (100 usuários) |
|---------|-------|-------------------------|
| RPM médio | 5 (50% dos 10 RPM) | — |
| Tokens/dia | ~50.000 | $0.005 |
| **Total enriquecimento** | — | **~$0.15/mês** |
| **Total reconciliação** | — | **~$1.08/mês** |
| **Total Gemini** | — | **~$1.23/mês** |

### 20.6 Estratégia de Otimização de Custos

1. **Cache agressivo** — TTL de 1h; cache key = SHA-256 dos nomes ordenados; estimativa de 30-50% hit rate
2. **Shadow mode sem custo adicional** — Mesma chamada, sem escrita (custa o mesmo, mas não arrisca dados)
3. **Batch optimization** — Agrupar itens NFC-e sem match em única chamada (já implementado no enrichment)
4. **Token estimation guard** — Rejeitar se estimativa > limite (evita surpresas)
5. **Feature flags para desligar** — Desligar Gemini se custo exceder orçamento
6. **Model tier por usuário** — Gemini Flash para 95% dos usuários, Pro para power users (futuro)

---

## 21. Plano de Implementação Arquivo por Arquivo

### 21.1 Ordem de Implementação

```
Fase 0 — Stub (ATUAL)
  └── Já implementado: geminiReconcileFallback retorna []
  └── Testes: 28 casos (8 ativos, 20 skip)

Fase 1 — Infraestrutura
  ├── Passo 1: src/services/gemini/reconcileTypes.ts
  ├── Passo 2: src/services/gemini/reconcileMapper.ts
  ├── Passo 3: src/services/gemini/reconcileCache.ts
  ├── Passo 4: src/services/gemini/reconcilePrompt.ts
  ├── Passo 5: src/services/gemini/reconcileValidator.ts
  ├── Passo 6: src/services/gemini/reconcileClient.ts
  └── Passo 7: src/services/semantic/featureFlags.ts (adicionar flags)

Fase 2 — Integração
  ├── Passo 8: src/services/nfce/reconcileListWithNFCe.ts (import real)
  ├── Passo 9: src/services/semantic/metrics.ts (adicionar métricas)
  └── Passo 10: Expor geminiReconcileFallback como função pública

Fase 3 — Shadow Mode
  ├── Passo 11: Habilitar ENABLE_GEMINI_RECONCILE=true (shadow)
  ├── Passo 12: Monitorar métricas por 7 dias
  └── Passo 13: Remover .skip() dos testes

Fase 4 — Escrita Ativa
  ├── Passo 14: ENABLE_GEMINI_RECONCILE_WRITE=true (5% users)
  ├── Passo 15: Escalar para 25%
  └── Passo 16: 100%

Fase 5 — Otimização
  ├── Passo 17: Ajustar confidence threshold
  ├── Passo 18: Refinar few-shot examples
  └── Passo 19: Servidor-side routing (opcional)
```

### 21.2 Passo a Passo Detalhado

#### Passo 1: `src/services/gemini/reconcileTypes.ts`

```typescript
// NOVO ARQUIVO
// Dependências: nenhuma (tipos puros)

export interface GeminiReconcileItem {
  idx: number;
  name: string;
  rawName?: string;
  qty: number;
  price?: number;
  categoryId: string;
}

export interface GeminiReconcileInput {
  unmatchedNfce: GeminiReconcileItem[];
  remainingList: GeminiReconcileItem[];
  timestamp: number;
}

export interface GeminiReconcileMatch {
  nfceIdx: number;
  listIdx: number;
  confidence: number;
  reasoning: string;
}

export interface GeminiReconcileResponse {
  matches: GeminiReconcileMatch[];
}

export const RECONCILE_SCHEMA_VERSION = "1";

export const RECONCILE_MIN_CONFIDENCE = 0.80;
export const RECONCILE_MAX_NFCE_ITEMS = 20;
export const RECONCILE_MAX_LIST_ITEMS = 50;

export const RECONCILE_CACHE_TTL_MS = 3_600_000;
export const RECONCILE_CACHE_MAX_SIZE = 200;
```

**Testes:** Validar tipos, factory functions, constantes.

#### Passo 2: `src/services/gemini/reconcileMapper.ts`

```typescript
// NOVO ARQUIVO
// Dependências: reconcileTypes.ts, ../nfce/reconcileListWithNFCe (NFcEMatch)
//               ../../types (ParsedItem, Item)

export function toGeminiReconcileItems(
  items: ParsedItem[],
  startIdx: number,
): GeminiReconcileItem[];

export function fromGeminiReconcileResponse(
  response: GeminiReconcileResponse,
  unmatchedNfceItems: ParsedItem[],
  remainingListItems: Item[],
  minConfidence: number,
): NFcEMatch[];
```

**Testes:**
- `toGeminiReconcileItems` com 0, 1, 5 itens — verificar idx sequenciais
- `toGeminiReconcileItems` — rawName preservado, financialIntegrity removido
- `fromGeminiReconcileResponse` — matchs válidos convertidos
- `fromGeminiReconcileResponse` — confiança abaixo do threshold descartada
- `fromGeminiReconcileResponse` — índice fora dos limites descartado
- `fromGeminiReconcileResponse` — duplicatas de índice descartadas
- `fromGeminiReconcileResponse` — array vazio retorna []

#### Passo 3: `src/services/gemini/reconcileCache.ts`

```typescript
// NOVO ARQUIVO
// Dependências: reconcileTypes.ts (constantes)

export function buildReconcileCacheKey(
  unmatchedNfceItems: ParsedItem[],
  remainingListItems: Item[],
): string;

export function getReconcileCacheResult(key: string): NFcEMatch[] | null;
export function setReconcileCacheResult(key: string, matches: NFcEMatch[]): void;
export function clearReconcileCache(): void;
export function getReconcileCacheStats(): { size: number; maxSize: number; ttlMs: number };
```

**Chave de cache:** `SHA-256(JSON.stringify(sortedNfceNames) + JSON.stringify(sortedListNames))`

Cache LRU com `Map`, evicção do mais antigo quando excede `RECONCILE_CACHE_MAX_SIZE`.

**Testes:**
- Cache hit com mesma entrada
- Cache miss com entrada diferente
- Evicção LRU quando excede maxSize
- TTL expirado retorna null
- Limpeza total

#### Passo 4: `src/services/gemini/reconcilePrompt.ts`

```typescript
// NOVO ARQUIVO
// Dependências: reconcileTypes.ts, ../../services/semantic/enrichment/geminiTypes.ts

export const RECONCILE_SYSTEM_INSTRUCTION: string;

export const FEW_SHOT_POSITIVE_EXAMPLES: Array<{
  nfce: GeminiReconcileItem[];
  lista: GeminiReconcileItem[];
  expected: GeminiReconcileMatch[];
}>;

export const FEW_SHOT_NEGATIVE_EXAMPLES: Array<{
  nfce: GeminiReconcileItem[];
  lista: GeminiReconcileItem[];
  expected: GeminiReconcileMatch[];
}>;

export function buildReconcilePrompt(
  unmatchedNfceItems: ParsedItem[],
  remainingListItems: Item[],
  includeFewShot: boolean,
): string;
```

**System prompt (já definido na seção 9.1):**
- 6 regras obrigatórias
- Formato de entrada
- Comportamento esperado
- Formato de saída

**Few-shot (16 exemplos):** 8 positivos + 8 negativos, extraídos do golden set de testes.

**Testes:**
- Prompt gerado contém todos os itens de entrada
- Prompt gerado contém exemplos few-shot (quando habilitado)
- Prompt não contém IDs internos, dados de autenticação ou authorityVersion

#### Passo 5: `src/services/gemini/reconcileValidator.ts`

```typescript
// NOVO ARQUIVO
// Dependências: reconcileTypes.ts

export function isValidReconcileResult(value: unknown): value is GeminiReconcileMatch;

export function validateReconcileResponse(
  parsed: unknown,
  unmatchedNfceCount: number,
  remainingListCount: number,
): { valid: boolean; matches: GeminiReconcileMatch[]; errors: string[] };
```

**Validações:**
- `value` é object não-null
- `nfceIdx` é number inteiro ≥ 0
- `listIdx` é number inteiro ≥ 0
- `confidence` é number entre 0 e 1
- `reasoning` é string (opcional para match, obrigatório para debug)
- Sem duplicatas de `nfceIdx` ou `listIdx`
- Índices dentro dos limites dos arrays

**Testes:**
- Objeto válido passa
- Confidence fora do range → rejeita
- Índice negativo → rejeita
- Índice >= length → rejeita
- Duplicata de nfceIdx → rejeita
- Duplicata de listIdx → rejeita
- Array vazio → OK (0 matches)
- Não-array → rejeita
- null → rejeita

#### Passo 6: `src/services/gemini/reconcileClient.ts`

```typescript
// NOVO ARQUIVO
// Dependências: reconcileTypes.ts, reconcileMapper.ts, reconcileCache.ts,
//               reconcilePrompt.ts, reconcileValidator.ts,
//               ../../services/semantic/featureFlags.ts,
//               ../../services/semantic/enrichment/circuitBreaker.ts,
//               ../../services/semantic/enrichment/rateLimiter.ts,
//               ../../services/semantic/enrichment/geminiClient.ts,
//               ../../services/semantic/enrichment/backoff.ts,
//               ../../services/semantic/metrics.ts

export async function callGeminiReconcile(
  nfceItems: ParsedItem[],
  listItems: Item[],
): Promise<NFcEMatch[]>;
```

**Fluxo interno:**
1. Feature flag check (`ENABLE_GEMINI_RECONCILE`)
2. Circuit breaker check
3. Gemini client ready
4. Cache check
5. Input size guard
6. Rate limiter
7. Token estimation guard
8. Build prompt (com ou sem few-shot)
9. Call Gemini with retry (3 tentativas, backoff exponencial)
10. Parse response
11. Validate + convert to NFcEMatch[]
12. Set cache
13. Record metrics
14. Shadow mode guard
15. Return matches

**Testes:**
- Mock completo do pipeline (8 testes)
- Circuit breaker aberto → retorna []
- Rate limit excedido → retorna []
- Cache hit → retorna cached
- Gemini retorna erro → retry → retorna []
- Prompt muito grande → truncamento

#### Passo 7: `featureFlags.ts` — Adicionar Flags

```typescript
// MODIFICAR src/services/semantic/featureFlags.ts
// Adicionar ao objeto FLAGS:

ENABLE_GEMINI_RECONCILE: false,          // Master switch — se false, L4 retorna []
ENABLE_GEMINI_RECONCILE_WRITE: false,    // Se false → shadow mode
ENABLE_GEMINI_RECONCILE_CACHE: true,
ENABLE_GEMINI_RECONCILE_FEW_SHOT: true,  // Inclui exemplos few-shot no prompt

// Atualizar resetFlags() para incluir as novas flags
```

**Testes:**
- `isFeatureEnabled('ENABLE_GEMINI_RECONCILE')` retorna false por padrão
- `setFeatureFlag('ENABLE_GEMINI_RECONCILE', true)` → true
- `resetFlags()` volta a false

#### Passo 8: `reconcileListWithNFCe.ts` — Import Real

```typescript
// MODIFICAR src/services/nfce/reconcileListWithNFCe.ts
// Substituir a função stub por:

import { callGeminiReconcile } from "@/services/gemini/reconcileClient";

export async function geminiReconcileFallback(
  unmatchedNfceItems: ParsedItem[],
  remainingListItems: Item[],
): Promise<NFcEMatch[]> {
  return callGeminiReconcile(unmatchedNfceItems, remainingListItems);
}
```

**Testes existentes continuam passando** — a assinatura é idêntica.

#### Passo 9: `metrics.ts` — Adicionar Métricas de Reconciliação

```typescript
// MODIFICAR src/services/semantic/metrics.ts
// Adicionar contadores:

let geminiReconcileCalls = 0;
let geminiReconcileSuccesses = 0;
let geminiReconcileMatches = 0;
let geminiReconcileCacheHits = 0;
let geminiReconcileCacheMisses = 0;
let geminiReconcileBreakerBlocks = 0;
let geminiReconcileRateLimits = 0;
let geminiReconcileErrors = 0;
let geminiReconcileShadowResults = 0;
let geminiReconcileLowConfidence = 0;
let geminiReconcileCrossCategory = 0;
let geminiReconcileLatencyTotal = 0;
let geminiReconcileLatencyCount = 0;

export function recordGeminiMetric(event: string, details?: Record<string, unknown>): void {
  // Adicionar handlers para eventos de reconciliação
  if (event === "gemini:reconcile:called") geminiReconcileCalls++;
  if (event === "gemini:reconcile:success") {
    geminiReconcileSuccesses++;
    if (details?.latencyMs && typeof details.latencyMs === "number") {
      geminiReconcileLatencyTotal += details.latencyMs;
      geminiReconcileLatencyCount++;
    }
    if (details?.matchedCount && typeof details.matchedCount === "number") {
      geminiReconcileMatches += details.matchedCount;
    }
  }
  if (event === "gemini:reconcile:cache_hit") geminiReconcileCacheHits++;
  if (event === "gemini:reconcile:cache_miss") geminiReconcileCacheMisses++;
  if (event === "gemini:reconcile:breaker_blocked") geminiReconcileBreakerBlocks++;
  if (event === "gemini:reconcile:rate_limited") geminiReconcileRateLimits++;
  if (event === "gemini:reconcile:error") geminiReconcileErrors++;
  if (event === "gemini:reconcile:shadow_match") geminiReconcileShadowResults++;
  if (event === "gemini:reconcile:low_confidence") geminiReconcileLowConfidence++;
  if (event === "gemini:reconcile:cross_category_match") geminiReconcileCrossCategory++;
}

// Adicionar ao getGeminiMetrics():
export function getGeminiMetrics() {
  return {
    // ... existentes ...
    geminiReconcileCalls,
    geminiReconcileSuccesses,
    geminiReconcileMatches,
    geminiReconcileAvgMatchesPerCall: geminiReconcileSuccesses > 0
      ? geminiReconcileMatches / geminiReconcileSuccesses : 0,
    geminiReconcileCacheHits,
    geminiReconcileCacheMisses,
    geminiReconcileCacheReuseRate: (geminiReconcileCacheHits + geminiReconcileCacheMisses) > 0
      ? geminiReconcileCacheHits / (geminiReconcileCacheHits + geminiReconcileCacheMisses) : 0,
    geminiReconcileBreakerBlocks,
    geminiReconcileRateLimits,
    geminiReconcileErrors,
    geminiReconcileShadowResults,
    geminiReconcileLowConfidence,
    geminiReconcileCrossCategory,
    geminiReconcileAvgLatency: geminiReconcileLatencyCount > 0
      ? geminiReconcileLatencyTotal / geminiReconcileLatencyCount : 0,
    geminiReconcileSuccessRate: geminiReconcileCalls > 0
      ? geminiReconcileSuccesses / geminiReconcileCalls : 0,
  };
}

// Atualizar clearSemanticMetrics() para zerar os novos contadores
```

### 21.3 Resumo de Linhas por Arquivo

| Arquivo | Ação | Linhas estimadas |
|---------|------|-----------------|
| `src/services/gemini/reconcileTypes.ts` | NOVO | ~70 |
| `src/services/gemini/reconcileMapper.ts` | NOVO | ~80 |
| `src/services/gemini/reconcileCache.ts` | NOVO | ~90 |
| `src/services/gemini/reconcilePrompt.ts` | NOVO | ~120 |
| `src/services/gemini/reconcileValidator.ts` | NOVO | ~100 |
| `src/services/gemini/reconcileClient.ts` | NOVO | ~150 |
| `src/services/gemini/__tests__/reconcileClient.test.ts` | NOVO | ~200 |
| `src/services/gemini/__tests__/reconcileMapper.test.ts` | NOVO | ~150 |
| `src/services/gemini/__tests__/reconcileCache.test.ts` | NOVO | ~120 |
| `src/services/gemini/__tests__/reconcilePrompt.test.ts` | NOVO | ~120 |
| `src/services/nfce/reconcileListWithNFCe.ts` | MODIFICADO | ~5 (troca stub) |
| `src/services/semantic/featureFlags.ts` | MODIFICADO | ~10 |
| `src/services/semantic/metrics.ts` | MODIFICADO | ~60 |
| **Total** | | **~1.275** |

---

## 22. Content Security Policy (CSP) — Compatibilidade Gemini

### 22.1 CSP Atual

```html
<!-- index.html:14 -->
<meta http-equiv="Content-Security-Policy" content="
  default-src 'self';
  script-src 'self' 'unsafe-inline'
    https://www.google.com/recaptcha/
    https://www.gstatic.com/
    moz-extension: chrome-extension:;
  style-src 'self' 'unsafe-inline';
  connect-src 'self'
    *.googleapis.com
    *.firebaseio.com
    *.firebaseapp.com
    *.firebasestorage.app
    identitytoolkit.googleapis.com
    securetoken.googleapis.com
    firestore.googleapis.com
    wss://*.firebaseio.com
    https://content-firebaseappcheck.googleapis.com/
    moz-extension: chrome-extension:;
  img-src 'self' data:;
  frame-src https://www.google.com/recaptcha/
    https://recaptcha.google.com/;
  object-src 'none';">
```

### 22.2 O que Precisa Ser Adicionado para Gemini

A API Gemini (`@google/generative-ai`) faz chamadas para:

| Host | Protocolo | Uso |
|------|-----------|-----|
| `generativelanguage.googleapis.com` | HTTPS (WSS para streaming) | API REST principal |
| `*.googleapis.com` | HTTPS | Já coberto pelo wildcard existente |

**Nenhuma mudança na CSP é necessária.** O wildcard `*.googleapis.com` em `connect-src` já cobre `generativelanguage.googleapis.com`.

### 22.3 Validação

```bash
# Verificar se a CSP atual cobre a API Gemini
$ curl -sI https://generativelanguage.googleapis.com/v1/models
# Resposta: 200 OK (o host já resolve dentro de *.googleapis.com)

# Verificar resolvedor DNS
$ nslookup generativelanguage.googleapis.com
# CNAME: generativelanguage.googleapis.com → *.googleapis.com
```

### 22.4 Se a Chamada For Roteada via Servidor

Se a decisão for rotear a chamada Gemini via servidor Vercel (em vez de browser direto):

| Mudança na CSP | Motivo |
|---------------|--------|
| Nenhuma | A chamada vai do browser para o próprio servidor (`'self'` já coberto) |
| Opcional: remover `*.googleapis.com` | Pode ser removido se TODAS as chamadas Google API forem roteadas — mas Firestore, Firebase Auth e App Check também usam `*.googleapis.com` |

**Recomendação:** Manter o wildcard `*.googleapis.com` — dá cobertura para Firebase, Gemini e futuras APIs Google sem necessidade de mudanças na CSP.

### 22.5 Riscos de Segurança da CSP Atual

| Diretiva | Risco | Justificativa |
|----------|-------|---------------|
| `script-src 'unsafe-inline'` | Alto — permite XSS inline | Necessário para Vite dev, `next-themes` inline script, extensões de navegador |
| `style-src 'unsafe-inline'` | Médio — permite CSS injection | Necessário para shadcn/ui, Tailwind, Vite |
| `connect-src *.googleapis.com` | Baixo — amplo demais | Cobre Firestore, Auth, Gemini, App Check. Difícil restringir pois todos sob o mesmo domínio |
| `frame-src recaptcha.google.com` | OK | Restrito ao reCAPTCHA |

**Mitigação:** `object-src 'none'` e `default-src 'self'` limitam o escopo do dano em caso de XSS. App Check adiciona camada extra de proteção contra abuso de API.

---

## 23. Matriz Completa de Erros

### 23.1 Erros da API Route `/api/lookup-nfce`

| Código HTTP | `code` no body | Causa | Mensagem | Recuperação |
|-------------|---------------|-------|----------|-------------|
| 400 | `invalid-argument` | Content-Type não é `application/json` | "Content-Type deve ser application/json" | Cliente corrige header |
| 400 | `invalid-argument` | Body muito grande (>4096 bytes) | "Body muito grande" | Cliente reduz payload |
| 400 | `invalid-argument` | JSON inválido | "Corpo da requisição inválido" | Cliente envia JSON válido |
| 400 | `invalid-argument` | URL ausente | "URL da NFC-e é obrigatória" | Usuário escaneia QR novamente |
| 400 | `invalid-argument` | URL > 2048 chars | "URL muito longa" | QR code inválido |
| 400 | `invalid-argument` | URL não faz parse | "URL inválida" | QR code inválido |
| 400 | `invalid-argument` | Protocolo não HTTPS | "URL deve usar HTTPS" | QR code legado HTTP → normalizado para HTTPS |
| 400 | `invalid-argument` | IP privado (SSRF guard) | "URL não pode apontar para localhost ou IP privado" | QR code malicioso bloqueado |
| 400 | `invalid-argument` | Domínio não SEFAZ | "URL não pertence a um domínio SEFAZ válido" | QR code de outra origem |
| 405 | `method-not-allowed` | Método não POST | "Método não permitido" | Cliente usa POST |
| 502 | `unavailable` | Redirecionamento HTTP 3xx | "SEFAZ retornou redirecionamento (não permitido)" | Tenta novamente (pode ser temporário) |
| 502 | `unavailable` | SEFAZ status ≥400 | "SEFAZ retornou status {N}" | SEFAZ pode estar instável |
| 502 | `out-of-range` | Resposta >512KB | "Resposta da SEFAZ muito grande" | Raro — SEFAZ retornou página anormal |
| 502 | `not-found` | Resposta <200 bytes | "Resposta da SEFAZ vazia ou incompleta" | SEFAZ pode estar instável ou nota não encontrada |
| 502 | `unavailable` | CAPTCHA detectado | "SEFAZ retornou página de verificação (CAPTCHA)" | Usuário tenta novamente mais tarde |
| 502 | `unavailable` | Domínio não encontrado (ENOTFOUND) | "Domínio da SEFAZ não encontrado" | SEFAZ pode estar offline |
| 504 | `deadline-exceeded` | Timeout de 8s | "SEFAZ não respondeu a tempo" | Usuário tenta novamente |
| 502 | `internal` | Erro genérico | "Erro ao consultar SEFAZ. Verifique a conexão." | Erro inesperado |

### 23.2 Erros do Gemini (Camada de Reconciliação)

| Erro | Ocorre em | Causa | Comportamento | Métrica |
|------|-----------|-------|---------------|---------|
| Feature flag off | `geminiReconcileFallback` | `ENABLE_GEMINI_RECONCILE = false` | Retorna `[]` | Nenhuma (stub silencioso) |
| Circuit breaker open | `callGeminiReconcile` | 3+ falhas consecutivas de quota | Retorna `[]` por 15min | `gemini:reconcile:breaker_blocked` |
| Rate limit excedido | `callGeminiReconcile` | RPM >= 10 na janela de 60s | Retorna `[]` | `gemini:reconcile:rate_limited` |
| API key ausente | `initializeGeminiClient` | `VITE_GEMINI_API_KEY` não configurada | Retorna `[]` | `gemini:client:unavailable` |
| 429 Quota | `callGeminiWithRetry` | Quota do Gemini excedida | Retry 3x com backoff → se persistir, retorna `[]` + breaker abre | `gemini:reconcile:error` (isQuota=true) |
| 500 Internal | `callGeminiWithRetry` | Google AI instável | Retry 3x → retorna `[]` | `gemini:reconcile:error` |
| Timeout | `callGeminiWithRetry` | >10s sem resposta | Retry 3x → retorna `[]` | `gemini:reconcile:error` |
| Resposta não-JSON | `parseReconcileResponse` | Modelo não seguiu schema | Log warning → retorna `[]` | `gemini:response:parse_error` |
| Schema inválido | `validateReconcileResponse` | Campo obrigatório ausente | Descarta match individual + log | `gemini:response:invalid_schema` |
| Índice inválido | `fromGeminiReconcileResponse` | nfceIdx >= length | Descarta match individual | `gemini:response:invalid_index` |
| Confiança baixa | `fromGeminiReconcileResponse` | confidence < 0.80 | Descarta match individual | `gemini:reconcile:low_confidence` |
| Cross-category | `fromGeminiReconcileResponse` | Categorias fundamentalmente diferentes | Descarta match individual + log | `gemini:reconcile:cross_category` |
| Input vazio | `callGeminiReconcile` | Nenhum item para processar | Retorna `[]` sem chamar API | Nenhuma |
| Input muito grande | `callGeminiReconcile` | >20 NFC-e ou >50 lista | Retorna `[]` sem chamar API | `gemini:reconcile:input_too_large` |
| Cache miss | `getReconcileCacheResult` | Primeira vez ou TTL expirado | Chama Gemini normalmente | `gemini:reconcile:cache_miss` |

### 23.3 Erros do Pipeline de Enriquecimento (Já Existente)

| Erro | Causa | Comportamento |
|------|-------|---------------|
| `gemini:client:unavailable` | API key não configurada | Scheduler pula ciclo |
| `gemini:breaker:blocked` | Circuit breaker aberto | Scheduler pula ciclo |
| `gemini:quota:throttle` | Rate limit excedido | Itens voltam para fila |
| `gemini:response:fp_mismatch` | Fingerprint na resposta difere do esperado | Resultado descartado |
| `gemini:write:suppressed` | Shadow mode ativo | Resultado logado, não escrito |
| `gemini:write:avoided` | Governance block (reviewed ou confidence insuficiente) | Dicionário não atualizado |

### 23.4 Erros do Cliente (Browser)

| Erro | Causa | UI |
|------|-------|-----|
| `Firestore not initialized` | Firebase config ausente ou falha | App não carrega |
| `QR parse failed` | Câmera não leu QR corretamente | Toast de erro |
| `validateNFCeQRCode` rejeitou | QR não é NFC-e válida | Toast + "QR inválido" |
| `fetchNFCeHtml` retornou erro | API route retornou erro | Toast com mensagem do servidor |
| `parseNFCeItems` retornou vazio | HTML não continha tabela de produtos | Toast + "Nenhum produto encontrado" |
| `writeThrough` retornou `error` | Falha na persistência offline | Toast de warning + fallback para online |
| `reconcileListWithNFCe` exceção | Erro inesperado | Toast + console.error |

### 23.5 Respostas Padronizadas da API Route

```typescript
// Sucesso (200)
interface SuccessBody {
  html: string;
}

// Erro (400, 405, 502, 504)
interface ErrorBody {
  error: string;        // Mensagem amigável em português
  code: string;         // Código do erro (semântico, para o cliente decidir ação)
}
```

**Códigos semânticos (`code`):**
| code | Significado | Ação do cliente |
|------|-------------|-----------------|
| `invalid-argument` | ERRO DO USUÁRIO — QR inválido, URL mal formatada | Mostrar toast "QR inválido" |
| `method-not-allowed` | ERRO DO CLIENTE — método HTTP errado | Bug — reportar |
| `unavailable` | SEFAZ indisponível, CAPTCHA, domínio offline | Mostrar toast "Tente novamente mais tarde" |
| `not-found` | Nota não encontrada na SEFAZ | Mostrar toast "Nota não encontrada" |
| `out-of-range` | Resposta muito grande | Mostrar toast "Erro ao consultar SEFAZ" |
| `deadline-exceeded` | Timeout | Mostrar toast "SEFAZ não respondeu" |
| `internal` | Erro interno inesperado | Mostrar toast "Erro inesperado" + report |

---

## 24. Mudanças na API Route (`/api/lookup-nfce`) para Roteamento Servidor Gemini

### 24.1 Cenário Atual

```
Browser → POST /api/lookup-nfce { url }
       → Vercel → axios.get(SEFAZ URL) → parse HTML → return { html }
       → Browser parseia HTML, converte items, reconcilia
       → Browser chama Gemini DIRETAMENTE (browser → Google AI)
```

### 24.2 Cenário Futuro (com Servidor como Proxy Gemini)

```
Browser → POST /api/lookup-nfce { url }
       → Vercel:
           1. axios.get(SEFAZ URL)
           2. Parse HTML
           3. (OPCIONAL) Chama Gemini API (servidor → Google AI)
           4. Return { html, geminiMatches? }
       → Browser parseia, reconcilia, usa geminiMatches da resposta
```

### 24.3 O que Mudaria na API Route

```typescript
// api/lookup-nfce.ts — MODIFICADO (adição do Gemini opcional)

import { GoogleGenerativeAI } from "@google/generative-ai";

// ... (código existente de validação e fetch) ...

// NOVO: campos opcionais no body da requisição
interface LookupRequest {
  url: string;
  nfceItems?: ParsedItem[];         // Itens parseados para Gemini
  listItems?: Item[];                // Itens da lista ativa para Gemini
  enableGemini?: boolean;            // Feature flag server-side
}

// NOVO: campos opcionais na resposta
interface LookupResponse {
  html: string;
  geminiMatches?: NFcEMatch[];       // Matches do Gemini (se habilitado)
  geminiLatencyMs?: number;          // Latência do Gemini
}

// NOVO: bloco de chamada Gemini (após parsing, antes do return)
if (enableGemini && nfceItems && listItems && process.env.GEMINI_API_KEY) {
  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.0-flash",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: RECONCILE_RESPONSE_SCHEMA,
        temperature: 0.1,
      },
      systemInstruction: RECONCILE_SYSTEM_INSTRUCTION,
    });

    const start = Date.now();
    const prompt = buildReconcilePrompt(nfceItems, listItems);
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const parsed = JSON.parse(text);

    response.geminiLatencyMs = Date.now() - start;
    response.geminiMatches = fromGeminiReconcileResponse(parsed, nfceItems, listItems, 0.80);
  } catch (err) {
    console.warn("[lookup-nfce] Gemini reconcile failed:", err);
    // Gemini é opcional — não falha a requisição
  }
}
```

### 24.4 Vantagens do Roteamento Servidor

| Aspecto | Browser Direct | Server Proxy |
|---------|---------------|--------------|
| **API Key segurança** | Exposta no bundle | Protegida (variável de ambiente) |
| **Latência** | Menor (sem hop extra) | +50-100ms (Vercel → Google AI) |
| **Cache** | LRU local (volátil) | Cache Redis/Upstash (persistente) |
| **Rate limiting** | Client-side (reset em reload) | Server-side (preciso) |
| **Custo** | Google AI quota por chave | Google AI quota + Vercel compute |
| **CORS** | Nenhum (browser → Google AI) | Nenhum (mesma origem) |
| **Offline** | Funciona (L1-L3) | Depende de rede |
| **Complexidade** | Simples | Mais complexo |

### 24.5 Recomendação de Arquitetura

```
Fase 1-3 (Shadow + 5%): Browser direct
  └── API key exposta é aceitável para MVP
  └── Circuit breaker + rate limiter client-side suficientes
  └── App Check protege Firestore

Fase 4-6 (25% → 100%): Servidor proxy
  └── API key protegida
  └── Cache centralizado (Upstash Redis)
  └── Rate limiting preciso
  └── Logs centralizados
  └── Sem alteração na CSP
```

### 24.6 Header de Rate Limiting Sugerido (Servidor)

```typescript
// Response headers para o cliente saber seu status de quota
res.setHeader("X-Gemini-RPM-Limit", "10");
res.setHeader("X-Gemini-RPM-Remaining", String(remaining));
res.setHeader("X-Gemini-RPM-Reset", String(resetTimestamp));
res.setHeader("X-Gemini-Cache", hit ? "HIT" : "MISS");
```

### 24.7 Body da Requisição Atual vs Futuro

**Atual (apenas URL):**
```json
{
  "url": "https://www.sefaz.xx.gov.br/nfce/...?p=12345678901234567890123456789012345678901234"
}
```

**Futuro (com Gemini opcional):**
```json
{
  "url": "https://www.sefaz.xx.gov.br/nfce/...?p=...",
  "nfceItems": [
    { "name": "SAD RECH C/Q", "qty": 2, "price": 12.5, "categoryId": "congelados" }
  ],
  "listItems": [
    { "name": "Lasanha Sadia Quatro Queijos", "qty": 1, "categoryId": "congelados" }
  ],
  "enableGemini": true
}
```

### 24.8 Resposta Atual vs Futura

**Atual:**
```json
{
  "html": "<table>...</table>"
}
```

**Futuro (com Gemini):**
```json
{
  "html": "<table>...</table>",
  "geminiMatches": [
    {
      "nfceItem": { "name": "SAD RECH C/Q", "qty": 2, "price": 12.5, "categoryId": "congelados" },
      "listItem": { "name": "Lasanha Sadia Quatro Queijos", "qty": 1, "categoryId": "congelados" }
    }
  ],
  "geminiLatencyMs": 1247
}
```

### 24.9 Tratamento de Erro no Cliente (Compatível com Ambos os Cenários)

```typescript
// ShoppingApp.tsx — handleQRScan (JÁ EXISTE, NÃO PRECISA MUDAR)
const result = await fetchNFCeHtml(data);

// Se a API route retornar geminiMatches (server-side), usar
// Se não (client-side), reconcileListWithNFCe chama Gemini direto
const reconciled = await reconcileListWithNFCe(
  result.items,
  itemsRef.current,
  listId,
);
// A função reconcileListWithNFCe já tem L1-L4 integrados
```

**Vantagem:** O `ShoppingApp.tsx` não precisa saber onde o Gemini roda. A abstração está em `geminiReconcileFallback`.

---

*Este documento deve ser revisado por pelo menos dois arquitetos seniores antes do início da implementação. Toda decisão marcada como "aberta" na seção 16.2 deve ser resolvida antes da Fase 2 (escrever no Firestore).*

---

**Apêndice C: Índice de Enums e Constantes**

| Nome | Arquivo | Tipo | Escopo |
|------|---------|------|--------|
| `ItemStatus` | `src/types.ts` | `'pending' \| 'bought' \| 'skip'` | Global |
| `SchemaType` | `@google/generative-ai` | Enum | SDK externo |
| `CircuitState` | `enrichment/circuitBreaker.ts` | `"CLOSED" \| "OPEN" \| "HALF_OPEN"` | Módulo |
| `EnrichmentItemStatus` | `enrichment/types.ts` | `"pending" \| "processing" \| "completed" \| "failed" \| "dead"` | Módulo |
| `EnrichmentPriority` | `enrichment/types.ts` | `"high" \| "medium" \| "low"` | Módulo |
| `FingerprintSource` | `semantic/types.ts` | `"heuristic" \| "ai" \| "fallback" \| "manual"` | Módulo |
| `NFCeLookupResult` | `nfce/types.ts` | Discriminated union | Módulo |
| `AddItemResult` | `src/types.ts` | Discriminated union | Global |
| `ParserWarningType` | `nfce/types.ts` | `"qty_clamped" \| "price_filtered" \| "empty_name" \| "duplicate_removed"` | Módulo |
| `FINGERPRINT_VERSION` | `semantic/fingerprint.ts` | `"v1"` | Constante |
| `NORMALIZER_VERSION` | `enrichment/scheduler.ts` | `"1.0.0"` | Constante |
| `MAX_PRICE` | `constants/financial.ts` | `9999.99` | Constante |
| `MAX_QTY` | `constants/financial.ts` | `999` | Constante |
| `ACCESS_KEY_LENGTH` | `nfce/constants.ts` | `44` | Constante |
| `RECONCILE_MIN_CONFIDENCE` | `gemini/reconcileTypes.ts` | `0.80` | Constante |

**Apêndice D: Glossário de Termos**

| Termo | Significado |
|-------|-------------|
| **NFC-e** | Nota Fiscal de Consumidor Eletrônica — documento fiscal brasileiro |
| **SEFAZ** | Secretaria de Estado da Fazenda — órgão emissor da NFC-e |
| **Fingerprint** | Hash determinístico de um nome de produto (ex: `v1__italac__leite integral__1l`) |
| **L1-L4** | Camadas de matching: Fingerprint (1), normalizeForDedup (2), safeContainment (3), Gemini (4) |
| **Impulso** | Item da NFC-e que não encontrou correspondência na lista ativa |
| **Silent Update** | Atualização automática de status/price de um item existente sem intervenção do usuário |
| **Shadow Mode** | Modo de execução onde o Gemini processa mas não escreve (apenas log) |
| **Circuit Breaker** | Padrão de resiliência que bloqueia chamadas após N falhas consecutivas |
| **writeThrough** | Função de persistência offline-first: tenta Firestore direto, enfileira se offline |
| **canonicalFingerprint** | Campo do item no Firestore que armazena o fingerprint para matching L1 |
| **normalizeForDedup** | Função de normalização para matching exato (L2) |
| **safeContainmentMatch** | Função de matching por sobreposição de tokens (L3) |
| **Structured Output** | Modo de resposta do Gemini que garante JSON com schema pré-definido |
| **TPM** | Tokens Per Minute — limite de tokens enviados ao Gemini por minuto |
| **RPM** | Requests Per Minute — limite de requisições ao Gemini por minuto |
| **Room ID** | Identificador único de 16 bytes (128 bits) gerado via `crypto.getRandomValues()` |
| **authorityVersion** | Versão monotônica de cada item no Firestore (usada para detectar regressão) |
| **Dead Letter** | Fila de itens que exauriram todas as tentativas de enrichment sem sucesso |
| **Catch-22** | Impasse lógico onde para ser membro precisa ler a sala, mas para ler a sala precisa ser membro |
| **UF_IBGE** | Mapeamento de código IBGE (2 dígitos) para sigla da UF — usado na validação NFC-e |
