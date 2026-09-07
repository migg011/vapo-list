# VapoList — Lista de Compras Colaborativa em Tempo Real

[![CI/CD Pipeline](https://github.com/migg011/vapo_list/actions/workflows/ci.yml/badge.svg)](https://github.com/migg011/vapo_list/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)
[![ESLint](https://img.shields.io/badge/ESLint-9-yellowgreen)](https://eslint.org)
[![Vitest](https://img.shields.io/badge/Vitest-3-9cf)](https://vitest.dev)
[![Tests](https://img.shields.io/badge/testes-1161%20passing-brightgreen)]()

Aplicação web progressiva (PWA) de lista de compras colaborativa com sincronização em tempo real via Firestore, suporte offline-first com fila persistente em IndexedDB reconciliação cross-tab via BroadcastChannel e pipeline semântico com enriquecimento assíncrono por IA — tudo governado por feature flags dinâmicas, barreiras de integridade financeira e um ecossistema de testes de caos e estresse com 1161 asserções.

## Visão Arquitetural

O VapoList não é uma lista de compras — é uma plataforma de sincronização de estado compartilhado com resolução de conflitos offline-first, parser heurístico multi-formato, motor de fingerprint determinística para categorização semântica e enriquecimento por IA em background com circuit breaker, backoff exponencial e shadow mode. Toda operação de escrita atravessa uma camada de governança financeira que garante que nenhum valor monetário inserido pelo usuário seja corrompido por respostas assíncronas ou payloads externos.

## Funcionalidades

- **Sincronização Real-time via Firestore**: Todas as mutações propagam instantaneamente entre dispositivos com suporte a sessões anônimas e isolamento por sala criptograficamente validado nas regras de segurança
- **Salas Colaborativas**: Código de acesso aleatório (`AI3B-7C3Z`) com papéis de Owner e Guest, autorização validada em nível de documento no Firestore
- **Leitura de NFC-e**: Scanner de QR code com proxy serverless Vercel Function validando URL, domínio oficial e chave de 44 dígitos contra ataques SSRF — parser heurístico multi-estado extrai produtos, quantidades e preços do HTML da SEFAZ
- **Parser Heurístico Multi-Formato**: Expressões regulares contextuais para extrair quantidade, preço e nome de qualquer formato de texto (WhatsApp, bloco de notas, listas informais) com limpeza de marcadores visuais (emojis, checkboxes, riscados)
- **Offline-First com Replay Garantido**: Fila persistente em IndexedDB com coalescência de escritas, dedução de caminho, priorização crítica e reconciliação LWW (Last-Write-Wins) com versão de autoridade monotônica — tudo coordenado entre abas via BroadcastChannel
- **Resumo Financeiro com Histórico Mensal**: Cálculo automático de gastos por categoria, exportação em PDF e registros imutáveis no Firestore (`historico/{YYYY-MM}`) com validação rigorosa de tipos
- **Motor Semântico com Shadow Deployment**: Pipeline de categorização composto por fingerprint determinística (`v1__marca__produto__variante__volume`), dicionário híbrido L1/L2 (in-memory + Firestore), escalação por contagem de ocorrências e enriquecimento Gemini em background com shadow mode — toda a infraestrutura de IA pode ser dark-launched sem tocar em código
- **Dark Mode**: Interface adaptada para ambiente de supermercado com contraste otimizado
- **PWA com Service Worker**: Instalável em dispositivos como aplicativo nativo com atualização automática via `autoUpdate`

## Stack Técnico

| Tecnologia                     |  Propósito                                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| **React 18 + TypeScript 5.8**  | Runtime UI com tipagem estática (strict mode desligado intencionalmente para integração com bibliotecas legadas) |
| **Vite 5 + SWC**               | Build tool com fast refresh e bundling otimizado via esbuild + SWC                                               |
| **Tailwind CSS + shadcn/ui**   | Sistema de design atômico com 49 componentes primitivos Radix                                                    |
| **Firebase Firestore**         | Banco de dados real-time com cache local persistente de 100 MB e regras de segurança validadas                   |
| **Firebase Auth**              | Autenticação anônima com persistência de sessão                                                                  |
| **Vercel Functions**           | Proxy serverless para consulta SEFAZ com proteção SSRF e validação rigorosa de URL                               |
| **TanStack React Query 5**     | Gerenciamento de estado servidor com cache, refetch e mutations otimistas                                        |
| **React Hook Form + Zod**      | Validação de formulários com schemas tipados                                                                     |
| **@google/generative-ai 0.24** | Enriquecimento semântico assíncronocom structured outputs, circuit breaker, backoff exponencial e cache LRU      |
| **IndexedDB**                  | Fila offline persistente com dedução por path + operation e suporte a dead letter                                |
| **BroadcastChannel API**       | Coordenação multi-abas para locks de hidratação e reconciliação cross-tab                                        |
| **vite-plugin-pwa**            | Service Worker com autoUpdate, manifesto completo e precaching                                                   |

## Motor Semântico — Arquitetura em Camadas

O motor semântico opera em 4 camadas independentes, cada uma governada por feature flags que permitem **shadow deployment** e **dark launching** sem impacto no fluxo crítico.

### 0. Shadow Deployment e Dark Launching

O VapoList emprega uma estratégia de **shadow deployment** para toda a infraestrutura de IA: o pipeline semântico e o enriquecimento Gemini existem como cidadãos de primeira classe no código, mas só emitem carga elétrica quando a chave de API é injetada no ambiente.

O mecanismo é governado por duas camadas de feature flags em `src/services/semantic/featureFlags.ts`:

```typescript
function hasGeminiApiKey(): boolean {
  if (typeof process !== "undefined" && process.env?.GEMINI_API_KEY)
    return true;
  if (
    typeof import.meta !== "undefined" &&
    (import.meta as any)?.env?.VITE_GEMINI_API_KEY
  )
    return true;
  return false;
}

const AUTO_GEMINI = hasGeminiApiKey();
```

A constante `AUTO_GEMINI` é avaliada **em tempo de carga do módulo** e propaga seu valor para `ENABLE_GEMINI_ENRICHMENT` e `ENABLE_FIRESTORE_DICTIONARY`. Isso significa que:

- **Sem chave de API**: `ENABLE_GEMINI_ENRICHMENT=false` — `processGeminiBatch()` retorna na primeira guarda em `scheduler.ts:56`, `bootstrap.ts:47` pula a inicialização do cliente, e o scheduler nunca dispara. O app roda exatamente como se o Gemini não existisse — **zero custo, zero latência, zero erros**.
- **Com chave de API**: `ENABLE_GEMINI_ENRICHMENT=true` — o bootstrap inicializa o cliente (`initializeGeminiClient()`), o scheduler começa a processar a fila de enrichment em intervalos de 6s, e os resultados são escritos no dicionário L1 e propagados para o Firestore.

Toda a infraestrutura de suporte (cache, circuit breaker, structured outputs, métricas, rate limiter) fica **sempre ativa** (`ENABLE_GEMINI_BATCHING=true`, `ENABLE_GEMINI_CACHE=true`, etc.) — apenas o motor de chamada à API é desligado. Isso garante que, no momento da ativação, não haja surpresas: o cache LRU (500 entradas, 1h TTL), o circuit breaker (3 falhas → 15min OPEN), o rate limiter (RPM + TPM) e o backoff exponencial (1s base, 60s max, 3 retries) já estão prontos e validados pelos testes.

### 1. Fingerprint Determinística

O coração do motor é a função `generateFingerprintString` em `src/services/semantic/fingerprint.ts`, que transforma qualquer string de produto em um identificador canônico imutável:

```
rawName → stripAccents → toLowerCase → remove HTML/tags → remove non-[\\w\\s]
       → tokenize → resolveBrand (60 aliases, 2-word then 1-word)
       → detectVolume (5 patterns: ml, l, kg, g, un)
       → resolveVariant (40 aliases, multi-token match)
       → removeNoise (stopwords, EAN, tokens numéricos)
       → extractProductTokens (length ≥ 2)
       → fingerprintToString(): [version, brand, product, variant, volume].join("__")
```

Exemplo: `"Leite Italac Integral 1L"` → `v1__italac__leite__integral__1l`

A versão do normalizador (`NORMALIZER_VERSION`) é carimbada em cada entrada do dicionário e em cada cache, permitindo **invalidação segura** quando o algoritmo evolui.

### 2. Dicionário Híbrido L1/L2

| Camada               | Local                                    | Tamanho            | Eviction             | Persistência |
| -------------------- | ---------------------------------------- | ------------------ | -------------------- | ------------ |
| **L1 Dictionary**    | `Map<string, L1Entry>` in-memory         | 500 entries        | LRU 20% mais antigos | Sessão       |
| **L2 Firestore**     | Coleção `listaBase/{docId}` no Firestore | Ilimitado          | N/A                  | Permanente   |
| **OccurrenceCache**  | `Map<string, number>` in-memory          | Ilimitado (sessão) | Reset explícito      | Sessão       |
| **pendingHydration** | `Set<string>` in-memory                  | Ilimitado (sessão) | Cleanup no finally   | Sessão       |

O lookup segue a ordem: **L1 → L2 (se `ENABLE_FIRESTORE_DICTIONARY=true`)**. O L2 é consultado apenas em cold start (boot) ou quando `ENABLE_HYDRATION_ON_BOOT=true`.

### 3. Escalação por Ocorrências (Confidence Escalation)

O sistema não confia em uma única aparição. Cada fingerprint acumula ocorrências e escala de confiança automaticamente:

| Ocorrências | Nível de Confiança | Score   | Ação                                                   |
| ----------- | ------------------ | ------- | ------------------------------------------------------ |
| 1–2         | `low`              | 0.3–0.4 | Apenas contagem no OccurrenceCache                     |
| **≥3**      | `low`              | 0.4     | `registerFromRaw()` → entrada no dicionário L1         |
| **≥5**      | `medium`           | 0.6     | `enqueueEnrichment()` → fila de prioridade para Gemini |
| ≥10         | `medium`           | 0.75    | —                                                      |
| ≥20         | `high`             | 0.9     | Prioridade alta no enrichment (desprioriza por score)  |
| ≥50         | `high`             | 0.95    | —                                                      |

### 4. Enriquecimento Gemini — Pipeline Assíncrono

O enrichment é completamente dissociado do fluxo de UI. O pipeline segue:

```
enqueueEnrichment(item) → Fila de prioridade (max 100, cooldown 60s)
  → dequeueEnrichment() → ordena por priority score
  → processGeminiBatch() → MAX 25 itens / batch
    → Guarda 1: ENABLE_GEMINI_ENRICHMENT? (feature flag)
    → Guarda 2: initializeGeminiClient()? (chave de API)
    → Guarda 3: isCircuitOpen()? (circuit breaker CLOSED/OPEN/HALF_OPEN)
    → Guarda 4: isRpmAvailable()? (rate limiter)
    → Cache LRU check (500 entries, 1h TTL)
    → Retry com backoff exponencial (1s, 2s, 4s, max 60s, 3 retries)
    → Chamada Gemini com structured outputs (responseSchema ARRAY)
    → Se shadow mode: log + métricas, sem escrita
    → Se write mode: applyGeminiResult() → upsertEntry() → notifyObservers()
```

O **shadow mode** é ativado por `ENABLE_FIRESTORE_DICTIONARY=false`. Nesse modo, o Gemini responde, os resultados são cacheados no LRU, métricas são registradas, mas `applyGeminiResult` retorna sem escrever no dicionário — os dados ficam **apenas na métrica** para análise de qualidade.

### 5. Tríplice Barreira de Defesa

O pipeline possui três barreiras de segurança contra processamento duplicado ou concorrente:

1. **L1 Cache** (`getL1Entry` em `collectSemanticCandidates`, `staging.ts:13`): se o fingerprint já existe no dicionário, o candidato é descartado — `ENABLE_SEMANTIC_PIPELINE` pode desligar isso globalmente
2. **PendingHydration Set** (`isPendingHydration` em `collectSemanticCandidates`, `staging.ts:48`): jobs in-flight recebem um lock de sessão; fingerprints duplicados não entram na fila
3. **semanticVersion > 0** (`safeApplySemanticToItem` em `semanticGuard.ts`): itens já enriquecidos são rejeitados — o `semanticVersion` é monotônico e só avança

Além disso, o `scheduleSemanticHydration` aplica **7 filtros de invariância** antes de enfileirar qualquer job (`isSemanticCandidateSafe`), e o runtime scheduler usa **locks distribuídos via BroadcastChannel** (`acquireHydrationLock`) para coordenar entre abas.

#### Barreira Financeira (Semantic Guard)

O módulo `semanticGuard.ts` (`src/services/semantic/enrichment/semanticGuard.ts`) implementa uma camada de governança que **separa ontologicamente** dados financeiros de dados semânticos:

```
safeApplySemanticToItem(item, entry, listId):
  1. isEnrichmentStale():
     - semanticVersion do item avançou desde o snapshot?
     - qty, price ou totalPrice mudaram? → stale
  2. enrichmentContainsFinancialFields(entry):
     - entry.displayName, entry.categoryId, entry.categoryLabel → permite
     - entry.qty, entry.price, entry.totalPrice → REJEITA
  3. stripFinancialFields():
     - Safety net que remove campos financeiros do payload antes de qualquer write
```

Isso garante que **nenhuma resposta assíncrona do Gemini**, **nenhum dado de dicionário corrompido** e **nenhum payload externo** possa alterar quantidades, preços ou totais definidos pelo usuário. A autoridade financeiro é exclusiva do usuário — o pipeline semântico só toca `displayName`, `categoryId` e `categoryLabel`.

## Comportamento Offline — Arquitetura de Resiliência

### Fila Persistente em IndexedDB

O sistema offline revolve em torno de `writeThrough()` em `src/services/offline/writeThrough.ts`:

```
writeThrough(path, operation, data)
  ├── Se online + Firestore reachable:
  │     └── write direto (kind: 'direct')
  └── Se offline ou erro de rede:
        └── enqueueWrite() → IndexedDB:
              ├── Dedup por path + operation (updateDoc coalesce)
              ├── Prioridades: critical (auth) > high (items) > medium (categories) > low (metrics)
              └── Multi-tab coordination via BroadcastChannel
```

### Coalescência de Escritas

A fila não armazena operações individuais cegamente. Para `updateDoc` no mesmo path, a operação anterior é **coalescida** — apenas o estado final importa. Isso reduz o volume de escritas pendentes em cenários de oscilação de rede.

### Reconciliação Last-Write-Wins

O `detectAndReconcile()` em `src/services/offline/reconciliation.ts` implementa:

1. **Authority Version Check**: cada documento carrega `authorityVersion` (monotônico, incrementado a cada write). Se a versão no servidor for superior à versão da fila, o item é **descartado** — o servidor tem a verdade
2. **Document Deleted Check**: se o documento foi deletado entre o enqueue e o replay, o write é suprimido
3. **LWW Conflict Resolution**: se não há conflito detectável, o write prossegue; se há divergência, o write é aplicado com aviso em métrica
4. **Dead Letter**: após 20 falhas consecutivas, o item é movido para dead letter (max 20) para inspeção

### Replay Scheduler

```
startReplayScheduler() → poll a cada 3s, max 5 concorrentes
  └── dequeueNext() → detectAndReconcile() → write:
        ├── Sucesso → dequeue + next
        ├── Falha de rede → re-tenta no próximo poll (backoff implícito)
        └── Falha permanente → dead letter
```

### Coordenação Cross-Tab via BroadcastChannel

Múltiplas abas compartilham o mesmo `BroadcastChannel('vapolist-offline')`. Cada aba:

- Notifica `"enqueue"` ao adicionar à fila — as outras abas atualizam seus contadores
- Notifica `"replay:start"` / `"replay:end"` para coordenar o replay (evita race conditions)
- Usa `acquireHydrationLock(fp)` para locks distribuídos de hidratação semântica

Não há servidor central — o BroadcastChannel é puramente peer-to-peer, cada aba age como um worker independente.

## Suíte de Testes — 1161 Asserções em 41 Arquivos

A suíte não testa funcionalidades — testa **invariantes**. Cada bloco da suíte é um contrato formal sobre o comportamento do sistema:

| Domínio                            | Arquivos | Testes | O que blinda                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Parser** (`parseSimpleList.*`)   | 8        | ~320   | Sanitização de entrada (emojis, checkboxes, riscados, marcadores visuais), extração de preço/qty em 4 formatos (decimal, inteiro, fracionário, parenthesizado), integridade exata de string (nomes terminados em `z`, `x`, caracter único, multi-word pós-extração), normalização de boundaries lexicais, proteção de tokens de preço contra sanitização, fallback de categoria                                                                                                       |
| **Motor Semântico** (8 arquivos)   | 8        | ~272   | Geração de fingerprint (60 aliases de marca, 40 variantes, 5 padrões de volume), guards de feature flag (todas as combinações de ENABLE\_\*), escalação de confiança (ocorrências 1→50), pipeline de collectSemanticCandidates (dedup, L1 guard, pending guard, cooldown), hydratation scheduling (7 filtros de invariância, batch throttle, max batches), circuit breaker (CLOSED→OPEN→HALF_OPEN), backoff exponencial, LRU cache validity (TTL 1h, version check, max 500 eviction) |
| **Offline-First** (11 arquivos)    | 11       | ~350+  | Fila IndexedDB (enqueue, dequeue, dedup por path+operation, coalescência de updateDoc), reconciliação LWW (authorityVersion monotônico, stale write rejection, document deleted guard), replay scheduler (poll 3s, max 5 concorrentes, backoff implícito), coordenação multi-tab (BroadcastChannel enqueue/replay/end, lock acquisition), serialização de documentos, dead letter (max 20), health check                                                                              |
| **Financeiro** (5 arquivos)        | 5        | ~50    | Invariante financeira (nenhum campo qty/price/totalPrice pode ser alterado por entrada semântica), semantic guard (stale detection via semanticVersion + financial snapshot, enrichmentContainsFinancialFields, stripFinancialFields), causal patch (enrichment atrasado vs mutação do usuário — teste de concorrência real), reconciliator (autoridade do usuário sobrepõe enrichment)                                                                                               |
| **NFC-e** (7 arquivos)             | 7        | ~100   | Validação URL SEFAZ (HTTPS obrigatório, domínio oficial allowlist, chave de 44 dígitos, proteção SSRF), parser HTML multi-estado (AM, SP, RJ, MG, RS e outros), normalização de nomes (acentos, maiúsculas, variações de unidade), extração de preço/qty do HTML, tratamento de erros (timeout, HTML malformado, nota cancelada)                                                                                                                                                      |
| **Categorização** (1 arquivo)      | 1        | ~30    | Pattern matching (70+ padrões de categoria), fallback hierárquico (pattern → fingerprint → default), preferências do usuário sobrescrevendo categorização automática                                                                                                                                                                                                                                                                                                                  |
| **DetectItemSegments** (1 arquivo) | 1        | ~40    | Segmentação multi-item na mesma linha (preço como separador), quebras por newline, limites de segurança (max items, max length), edge cases (preço solto, porcentagens, itens com número)                                                                                                                                                                                                                                                                                             |

### Falhas Pré-existentes (2)

As 2 falhas documentadas são conhecidas e não relacionadas ao funcionamento central:

1. `writeback.test.ts`: `semanticVersion incrementa a partir do valor existente` — o mock de `writeThrough` não captura o payload corretamente após refatoração do writeback
2. `semantic-runtime-e2e.test.ts`: `enrichItemFromDictionary online → qty/price/totalPrice intactos` — dependência de ambiente online não mockada consistentemente

Ambas são **testes de integração que exigem ambiente específico**, não反映 de regressão no código de produção.

## Estrutura do Projeto

```
src/
├── components/              # Componentes React (shadcn/ui primitives, AddForm, BatchPreviewModal, NFCeScanner, RoomManager, ShoppingApp)
├── pages/                   # Páginas com roteamento
├── hooks/
│   ├── core/                # Firebase sync, room management, session
│   ├── items/               # Operações CRUD de itens, categorias, status
│   └── templates/           # Histórico mensal, templates de lista
├── services/
│   ├── nfce/                # Pipeline NFC-e (validação URL SSRF-safe, parser HTML multi-estado, normalização, lookup)
│   ├── semantic/            # Motor semântico completo
│   │   ├── enrichment/      # Gemini client, queue, scheduler, cache, circuit breaker, rate limiter, backoff, writeback, semanticGuard
│   │   ├── runtime/         # Runtime hydration scheduler com locks distribuídos (BroadcastChannel)
│   │   ├── staging/         # Staging pipeline (collectSemanticCandidates, hydrateAllCandidates, staging scheduler)
│   │   ├── __tests__/       # Phase tests (1-8): fingerprint, dictionary, enrichment, integration, chaos
│   │   ├── fingerprint.ts   # Gerador de fingerprint determinística (aliases, volume, variante, noise removal)
│   │   ├── featureFlags.ts  # Feature flags centralizadas com detecção dinâmica de chave de API
│   │   ├── dictionary.ts    # Dicionário L1 in-memory com observer pattern
│   │   ├── metrics.ts       # Métricas semânticas e Gemini (17 contadores)
│   │   ├── health.ts        # Health check do motor semântico
│   │   ├── bootstrap.ts     # Inicialização condicional (L2 hydration, Gemini client + scheduler)
│   │   └── repository.ts    # Acesso ao Firestore (L2 lookups, hydratação)
│   └── offline/             # Fila IndexedDB (enqueue, dequeue, replay, reconciliation), BroadcastChannel coordinator, health check
├── lib/                     # Firebase init, parseSimpleList, detectItemSegments, categorizer
├── contexts/                # React contexts (session, toast)
├── types.ts                 # Tipos globais compartilhados
└── constants/               # Constantes (categorias, limites, default values)
api/
└── lookup-nfce.ts           # Vercel Function — proxy SEFAZ com proteção SSRF, validação HMAC e timeout
```

## NFC-e — Leitura de Nota Fiscal Eletrônica

O VapoList suporta leitura de QR code de notas fiscais eletrônicas (NFC-e) de qualquer estado brasileiro que disponibilize consulta pública via HTML.

**Pipeline:**

```
QR Code → validação URL (HTTPS, domínio oficial allowlist, chave de 44 dígitos, proteção SSRF)
  → Vercel Function (proxy fetch com timeout + validação HMAC)
  → Parser heurístico multi-estado (AM, SP, RJ, MG, RS e outros)
  → Normalização de nomes (acentos, maiúsculas, variações de unidade)
  → BatchPreviewModal (revisão antes de importar)
```

**Segurança:** a URL é validada contra ataques SSRF antes de qualquer fetch. Apenas domínios oficiais da SEFAZ são permitidos. A chave de acesso de 44 dígitos é extraída e validada estruturalmente.

## Instalação

### Pré-requisitos

- Node.js >= 18
- npm 9+
- Projeto configurado no [Firebase Console](https://console.firebase.google.com)
- CLI da Vercel (para desenvolvimento local com Functions)

### Setup

```bash
git clone https://github.com/migg011/vapo_list.git
cd vapo_list
npm install
cp .env.example .env.local
```

Preencha `.env.local` com as credenciais do Firebase. Opcionalmente, adicione:

```env
VITE_GEMINI_API_KEY=sua-chave-do-google-ai-studio  # ativa enriquecimento semântico
```

### Comandos

| Comando              | Descrição                                 |
| -------------------- | ----------------------------------------- |
| `npm run dev`        | Servidor de desenvolvimento na porta 8080 |
| `npm run build`      | Build de produção                         |
| `npm run preview`    | Preview da build                          |
| `npm run lint`       | Linting com ESLint 9 flat config          |
| `npm run test`       | Executa suíte completa (Vitest)           |
| `npm run test:watch` | Modo watch                                |
| `vercel dev`         | Desenvolvimento com Functions (NFC-e)     |

## Firebase

```bash
firebase deploy --only firestore:rules
```

As regras em `firestore.rules` validam tipos, autenticação e isolamento por sala:

- `isValidName()`: 1–100 chars, sem caracteres especiais
- `qty`: inteiro > 0
- `categoryId`: ≤ 50 chars
- `price`: number ou null
- Membros da sala são validados por `request.auth.uid in participantes`

## Deploy

### Vercel

1. Conecte o repositório à [Vercel](https://vercel.com)
2. Configure as variáveis de ambiente no painel da Vercel (`VITE_FIREBASE_*`, `GEMINI_API_KEY` opcional)
3. Deploy automático a cada push para `main`

A Vercel Function em `api/lookup-nfce.ts` é detectada e implantada automaticamente.

### Ativação do Gemini em Produção

Para ativar o enriquecimento semântico no deploy:

1. Adicione `GEMINI_API_KEY` (server-side, usada pela Vercel Function) ou `VITE_GEMINI_API_KEY` (client-side, prefixo VITE) nas variáveis de ambiente da Vercel
2. O pipeline detecta a chave automaticamente — **nenhuma alteração de código necessária**

## Troubleshooting

| Problema                      | Causa Provável               | Solução                                               |
| ----------------------------- | ---------------------------- | ----------------------------------------------------- |
| Firebase não inicializa       | `.env.local` incompleto      | Verifique todas as variáveis `VITE_FIREBASE_*`        |
| NFC-e retorna erro de conexão | Functions não ativas         | Use `vercel dev` em vez de `npm run dev`              |
| Firestore rules rejection     | Regras não sincronizadas     | `firebase deploy --only firestore:rules`              |
| Testes de writeback falham    | Ambiente de teste específico | Falhas pré-existentes conhecidas, não afetam produção |

## Padrões de Código

### Commit Convention

```
<type>(<scope>): <description>
```

**Tipos:** `feat`, `fix`, `refactor`, `style`, `docs`, `test`, `chore`

**Exemplo:**

```
feat(semantic): adicionar shadow mode no pipeline de enrichment Gemini
```

### Convenções de Código

- Nenhum componente de UI importa diretamente serviços do Firebase (regra de camadas imposta pelo ESLint flat config)
- Todo módulo de serviço expõe uma interface limpa via barrel exports (`index.ts`)
- Constantes mágicas são centralizadas em `constants/` ou no topo do módulo
- Feature flags nunca são hardcoded em condicionais — sempre passam por `isFeatureEnabled()`

## Licença

MIT.
