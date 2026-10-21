# Glossário da Reforma

> **Fonte única de nomenclatura** durante a reforma de Clean Code (ver `AGENTS.md`).
> Todo identificador novo nasce seguindo este critério. Mudança de nome aqui exige
> decisão registrada; o mantenedor tem **veto** durante as fases.

---

## 1. Critério

1. **Idioma:** PT-BR nativo, **camelCase sem acento e sem `ç`** em identificadores
   (`precoTotal`, nunca `preçoTotal`).
2. **PascalCase** para componentes, páginas, interfaces, types, enums e classes de erro.
3. **MAIÚSCULAS** para constantes de módulo (`BANDEIRAS_DE_FUNCAO`, `CATEGORIAS_PADRAO`).
4. **`use` + camelCase** para hooks customizados (`useSincronizacaoFirebase`).
5. **Substantivo** nomeia coisas; **verbo** nomeia ações (`calcularTotalNota()`).
6. Termo em inglês só entra se estiver na **lista fechada** do §2 — fora dela, é
   traduzido ou o caso é registrado como decisão.
7. **Predicados booleanos** são frase: **sujeito + Esta/Contem/Possui**
   (`snapshotEstaObsoleto`, `enriquecimentoEstaObsoleto`,
   `estaFinanceiramenteResolvido`) — nunca verbo solto tipo `eSnapshot…`
   (o "e" de "é" sem acento vira lixo visual).
8. **Escopo de limpeza por domínio:** quando um domínio é renomeado, a **mesma fase**
   leva comentários, JSDoc e descrições `it()`/`describe()` para PT-BR e mata
   abreviações/letras isoladas — um domínio nasce limpo, sem dívida acumulada.

## 2. Lista fechada de termos que permanecem em inglês

Extensão desta lista só por decisão registrada durante a revisão da fase.

| Termo | Motivo |
|---|---|
| `Firebase, Firestore, Gemini, Vercel, React, Vite, Tailwind, Node, npm` | nomes próprios de ferramenta |
| `QR, NFC-e, ID, URL, JSON, API, HTTP, HTML, CSS` | siglas/tecnologia universais |
| `token, cache, hook, snapshot, batch, mock, fingerprint, ean, uid, patch, parser, payload` | termos consagrados no domínio/detalhamento técnico |
| `item` | grafia correta em português (a mesma da inglesa) |
| `degradação` | a operação continua, mas um recurso opcional falhou (≠ falha) |
| `dark mode, build, dev/prod` | convenção universal de UI/entrega |

## 3. Contratos que **nunca** mudam de nome

- **Env vars:** `VITE_FIREBASE_*` (e quaisquer `VITE_*` novas). A
  `GEMINI_API_KEY` e a `VITE_GEMINI_API_KEY` foram removidas na fase 4, com a
  integração da IA.
  (e quaisquer `VITE_*` novas).
- **Pacotes npm** e seus IDs de import.
- **Doc ID de histórico:** `YYYY-MM`.
- Chave de sala: `^[A-Z0-9-]{4,16}$`.

## 4. Decisões de nomenclatura já tomadas

| Tema | Nome (PT-BR) | Nome antigo (EN) |
|---|---|---|
| Coleção de itens da sala | `itens` | `items` |
| Coleção de mapeamentos | `mapeamentosProduto` | `product_mappings` |
| Dicionário base (listaBase) | `dicionarioProdutos` | `listaBase` |
| Status do item | `pendente \| comprado \| ignorado` | `pending \| bought \| ignored` |
| Origem semântica | `heuristica \| ia \| reserva \| manual` | `heuristic \| ia \| reserve \| manual` |
| Resultado de escrita | `tipo: 'direto' \| 'naFila'` | `direct \| queued` |
| Resultado de adição | `tipo: 'adicionado' \| 'mesclado'` | `added \| merged` |
| Ponto único de escrita | `escreverNoFirestore({ caminho, operacao, dados, prioridade })` | `writeThrough(path, op, data, opts)` |
| Fonte da verdade monetária | `precoTotal` | `totalPrice` |
| Fonte única de categorias | `CATEGORIAS_PADRAO` | `DEFAULT_CATEGORIES` |

> **Migração:** campos/valores do Firestore mudam junto com o código, mas só na
> **fase 14** (backup + script + janela de 2 semanas nas rules).

## 5. Mapa por domínio (fases 2–11)

Cada fase de renomeio **registra aqui** o que mudou, para manter o histórico vivo.
O mapa completo old→new é gerado por domínio na própria fase (grep + codemod), não
é responsabilidade deste documento.

| Fase | Domínio | Status |
|---|---|---|
| 2 | financeiro | ✅ concluída (15/10/2026) |
| 3 | categorização | ⬜ pendente |
| 4 | semântico | ⬜ pendente |
| 5 | nfce | ⬜ pendente |
| 6 | foraLinha | ⬜ pendente |
| 7 | ean / análises | ⬜ pendente |
| 8 | biblioteca / contextos | ⬜ pendente |
| 9 | ganchos | ⬜ pendente |
| 10 | componentes | ⬜ pendente |
| 11 | páginas / app | ⬜ pendente |

### Fase 2 — financeiro (✅ 15/10/2026)

- **Pasta/arquivos:** `services/financial/` → `services/financeiro/` (`tipos`, `invariantes`,
  `metricas`, `reconciliador`, `patchCausal`, `guardaSemantica`); `constants/financial.ts` →
  `constants/financeiro.ts`; testes renomeados (`caosDoPatchCausal`, `edicaoManualFinanceira`,
  `invariantes`, `auditoriaDoPipeline`, `caosDoReconciliador`, `caosDaGuardaSemantica`).
- **Funções/tipos:** `inferFinancialValues` → `inferirValoresFinanceiros`,
  `reconcileCausalPatch` → `reconciliarPatchCausal`, `createCausalPatch` → `criarPatchCausal`,
  `safeApplySemanticToItem` → `aplicarEnriquecimentoSemanticoSeguro`, `CausalPatch` → `PatchCausal`,
  `AdjustmentReason` → `MotivoDoAjuste`, `FinancialConfidence` → `ConfiancaFinanceira`,
  `MAX_PRICE`/`MAX_QTY` → `PRECO_MAXIMO`/`QUANTIDADE_MAXIMA` etc.
- **Propriedades de API:** `writePayload` → `payloadDeEscrita`, `discarded` → `descartado`,
  `applied`/`reason` (guard) → `aplicado`/`motivo`, `unitPrice`/`quantity` (resultados internos)
  → `precoUnitario`/`quantidade`.
- **Fora de escopo registrado:** campos espelhados do `Item` (`qty`, `price`, `totalPrice`,
  `authorityVersion`, `originId`, `rawPrices`) e campos PERSISTIDOS dos payloads semânticos
  (`confidence`, `canonicalFingerprint`…), valores de enum (`'pending'`,
  `'UNIT_DUPLICATED_FROM_TOTAL'`) — mudam na fase 14 / na fase própria dos campos.
  **Lição:** `confidence` do payload de enriquecimento é gravado no documento do item;
  a suíte pegou a tentativa de renomeio e o nome foi revertido.

### Fase 2.5 — limpeza do domínio financeiro (✅ 15/10/2026)

Segunda rodada da fase 2: Clean Code além dos identificadores (decisão do mantenedor —
regra contínua para as fases 3–11, §1.8).

- **Comentários/JSDoc:** todos os 12 arquivos do domínio em PT-BR; corrigidos os híbridos
  que o codemod da fase 2 corrompeu (inglês + palavra PT injetada, ex.: *"payloads
  **descartado** because…"*, *"MUST use **corrigido** values"*).
- **Descrições BDD:** todos os `it()`/`describe()` dos 6 testes do domínio em PT-BR (§10).
- **Predicado:** `eSnapshotObsoletoPorVersao` → `snapshotEstaObsoleto` (regra §1.7).
- **Propriedades de API:** `valid` → `valido` (retorno de `validarPatchCausal`); `state`/`log`
  → `estado`/`registro` (retorno de `reconciliarEstadoFinanceiro`).
- **Abreviações mortas:** `val`, `key`, `snap`, `clean`, `result`, `r`, `s`, `st`, `ctx`,
  `invariant`, `fromFS`, `stored`, `p1/p2/p3` → nomes completos.
- **Argumentos:** `montarSnapshot` (10 args) → objeto de configuração único (AGENTS §4).
- **Achado:** teste `invariantes.test.ts` tinha descrição contradizendo a própria asserção
  (`"sanitizes qty (negative → 1)"` com `toBe(-5)`); nome corrigido para
  `"NÃO saneia qty (negativo permanece)"`, asserção intocada.
- **Fora de escopo:** strings de `motivo` em inglês (ex.: `'financially resolved'`,
  `'stale'`) — são valores de diagnóstico; convertem para PT-BR na fase 12 junto com as
  exceções estruturadas.

### Fase 3 — categorização (✅ 15/10/2026)

- **Pasta/arquivos:** `services/categorization/` renomeado por dentro (`types`,
  `normalizer`, `categorizer`, `userPreferences`, `patternDictionary`, `tokenDictionary`);
  teste movido `categorization-audit.test.ts` → `auditoriaDaCategorizacao.test.ts`;
  `constants/categories.ts` limpo.
- **Funções:** `categorize` → `categorizar`, `categorizeBulk` → `categorizarParaId`,
  `normalizeName`/`normalizeKey`/`tokenize` → `normalizarNome`/`normalizarChave`/`tokenizar`,
  `createPreference` → `criarPreferencia`, `incrementPreference` → `incrementarPreferencia`,
  `mergePreferences` → `mesclarPreferencias`, `buildPreferenceKey` → `montarChaveDePreferencia`,
  `clearPreferences` → `limparPreferencias`, `getMatchingPatterns` → `buscarPadroesCorrespondentes`.
- **Tipos:** `CategoryScore` → `PontuacaoDaCategoria`, `CategorizationResult` → `ResultadoDaCategorizacao`,
  `UserPrefEntry` → `EntradaDePreferenciaDoUsuario`, `UserPreferences` → `PreferenciasDoUsuario`,
  `PatternEntry` → `EntradaDePadrao`.
- **Constantes:** `TOKEN_SCORES` → `PONTUACOES_POR_TOKEN`, `STOP_WORDS` → `PALAVRAS_DE_PARADA`,
  `PATTERNS` → `PADROES`, `PREFERENCE_BOOST` → `BONUS_DE_PREFERENCIA`,
  `FALLBACK_CATEGORY` → `CATEGORIA_DE_RESERVA`, `DEFAULT_CATEGORIES` → `CATEGORIAS_PADRAO`,
  `LEGACY_CATEGORY_MAP` → `MAPEAMENTO_DE_CATEGORIAS_LEGADO`, `ITEM_STATUS` → `STATUS_DO_ITEM`
  (chaves `PENDENTE`/`COMPRADO`/`IGNORADO`).
- **Propriedades internas:** `score` → `pontuacao`, `reason` → `motivo`, `scores` → `pontuacoes`,
  `pattern` → `padrao`; `confidence` → `confianca` com **valores traduzidos**
  (`'alta' | 'media' | 'baixa'` — não persistidos).
- **Persistidos mantidos (fase 14):** `categoryId`, `count`, `lastUsed`
  (mapa `categorizationPreferences` no doc da sala), valores `'pending' | 'bought' | 'skip'`,
  `name`/`color` dos objetos de categoria (tipo global `Category`), `autoDetected`/`fromUserPref`
  do `AddItemResult`.
- **Lição:** a varredura de consumidores precisa cobrir aspas duplas e caminhos relativos
  (`"../categorization/categorizer"`) — o grep com aspas simples perdeu `convertNFCeItems`;
  o `tsc` pegou.

### Fase 4 — semântico (✅ 19/10/2026)

Fecha o legado da fase 3 (pasta e nomes de arquivo da categorização) e renomeia o
domínio semântico inteiro.

- **Pastas/arquivos:** `services/semantic/` → `services/semantico/`,
  `services/semantic/enrichment/` → `services/semantico/enriquecimento/`,
  `services/semantic/staging/` → `services/semantico/preparacao/`; 43 arquivos
  renomeados (`dictionary.ts` → `dicionario.ts`, `queue.ts` → `fila.ts`,
  `writeback.ts` → `gravacaoDeRetorno.ts`, `staging/index.ts` → `preparacao/index.ts`…);
  `services/categorization/` → `services/categorizacao/` (7 arquivos) — a fase 3 havia
  renomeado os símbolos mas deixou pasta e nomes de arquivo em inglês.
- **Funções:** `lookupSemantic` → `buscarSemantica`, `recordSemanticMetric` →
  `registrarMetricaSemantica`, `isFeatureEnabled` → `funcionalidadeEstaAtiva`,
  `getSemanticReport` → `obterRelatorioSemantico`, `generateFingerprintString` →
  `gerarFingerprintComoTexto`, `enrichItemFromDictionary` →
  `enriquecerItemDoDicionario`, `computeEscalatedConfidence` →
  `calcularConfiancaEscalada`, `scheduleSemanticHydration` →
  `agendarHidratacaoSemantica`, `collectSemanticCandidates` →
  `coletarCandidatosSemanticos`.
- **Tipos:** `SemanticDictionaryEntry` → `EntradaDoDicionarioSemantico`,
  `Confidence` → `ConfiancaSemantica`, `SemanticFingerprint` → `FingerprintSemantico`,
  `FingerprintSource` → `FonteDoFingerprint`, `RevisionSnapshot` →
  `InstantaneaDaRevisao`, `SemanticLookupResult` → `ResultadoDaBuscaSemantica`,
  `EnrichmentItem` → `ItemDeEnriquecimento`, `SemanticCandidate` →
  `CandidatoSemantico`, `SemanticStatus` → `SituacaoSemantica`,
  `HydrationJob` → `TarefaDeHidratacao`, `StagingResult` → `ResultadoDaPreparacao`.
- **Constantes:** `BRAND_ALIASES` → `MAPEAMENTO_DE_MARCAS`, `STOPWORDS` →
  `PALAVRAS_DE_PARADA`, `VOLUME_PATTERNS` → `PADROES_DE_VOLUME`, `FLAGS` →
  `BANDEIRAS`, `NORMALIZER_VERSION` → `VERSAO_DO_NORMALIZADOR`, `MAX_L1_SIZE` →
  `TAMANHO_MAXIMO_DA_CAMADA1`, `SEMANTIC_INSTRUCTIONS` → `INSTRUCAO_DO_SISTEMA`.
- **Propriedades internas:** `hit` → `acerto`, `entry` → `entrada`, `jobs` → `tarefas`,
  `brand`/`product`/`variant`/`raw` → `marca`/`produto`/`variante`/`bruto` (tipos em
  memória `FingerprintSemantico`/`ProdutoNormalizado`), `canonicalName` →
  `nomeCanonico` (idem, em memória).
- **Contrato da Gemini:** a integração com a IA foi **removida** do app na fase 4 —
  Function `api/enrich-item.ts`, pasta `services/semantico/enriquecimento/` (13 arquivos),
  stub `geminiReconcileFallback` (nfce) e as env vars `GEMINI_API_KEY`/`VITE_GEMINI_API_KEY`.
  O schema de saída deixou de existir, então não há contrato a renomear. O que sobrou é
  o pipeline semântico **local**: fingerprint → dicionário L1/L2 → escrita no item via
  `semantico/gravacaoDeRetorno.ts` (movido para a raiz do domínio).
- **Bandeiras restantes:** `ENABLE_SEMANTIC_PIPELINE`, `ENABLE_FIRESTORE_DICTIONARY` e
  `ENABLE_RUNTIME_METRICS` (em inglês — registry compartilhado com o domínio offline,
  unificar na fase 6). As de IA (`ENABLE_GEMINI_*`) e as do pipeline de enriquecimento
  (`ENABLE_HYDRATION_ON_BOOT`, `ENABLE_CONFIDENCE_ESCALATION`, `ENABLE_REVISION_HISTORY`,
  `ENABLE_SHADOW_LOGGING`) foram removidas junto com a IA.
- **Persistidos mantidos (fase 14):** `canonicalFingerprint`, `canonicalName`,
  `displayName`, `categoryId`, `categoryLabel`, `source`, `confidence.level`/`score`,
  `reviewed`, `updatedAt`, `normalizerVersion`, `eans`, `revision.*` e os valores
  `'heuristic' | 'ai' | 'fallback' | 'manual'` e `'high' | 'medium' | 'low'`.
  O valor `'ai'` (fonte da IA) permanece porque documentos antigos podem conter ele.
- **Mantidos por decisão:** chaves `ENABLE_*` (registry compartilhado com o domínio
  offline — unificar na fase 6); strings de métrica (`"lookup:hit:l1"`, `"gemini:*"`) e
  seus detalhes (fase 12); `fingerprint`, `cache`, `token`, `batch`, `patch`,
  `payload` (lista fechada §2); `index.ts` como barrel (convenção de módulo, como
  `services/offline/index.ts`).
- **Lição:** renomear variável local por regex global corrompre API e campo persistido
  (`Object.entries()` → `Object.entradas()`, `confidence.score` → `confidence.pontuacao`).
  O caminho seguro é ancorar por tipo (`ResultadoDeEnriquecimentoDoGemini`) e usar o `tsc`
  como oráculo — cada erro aponta exatamente o que falta.

### Fase 5 — NFC-e (✅ 19/10/2026)

- **Pasta/arquivos:** `services/nfce/` — 12 arquivos de código + 10 de teste renomeados:
  `constants.ts` → `constantes.ts`, `convertNFCeItems.ts` → `converterItensDaNfce.ts`,
  `nfceLookup.ts` → `consultaDaNfce.ts`, `normalizationCache.ts` → `cacheDeNormalizacao.ts`,
  `normalizeNFCeName.ts` → `normalizarNomeDaNfce.ts`, `observability.ts` → `observabilidade.ts`,
  `parseNFCeHtml.ts` → `analisarHtmlDaNfce.ts`, `reconcileListWithNFCe.ts` →
  `reconciliarListaComNfce.ts`, `registry.ts` → `registro.ts`, `registryTypes.ts` →
  `tiposDoRegistro.ts`, `types.ts` → `tipos.ts`, `utils.ts` → `utilitarios.ts`,
  `validateNFCe.ts` → `validarNfce.ts`.
- **Funções:** `convertNFCeItems` → `converterItensDaNfce`, `fetchNFCeHtml` →
  `buscarHtmlDaNfce`, `parseNFCeItems` → `analisarItensDaNfce`, `reconcileListWithNFCe` →
  `reconciliarListaComNfce`, `addImpulseItems` → `adicionarItensDeImpulso`,
  `validateNFCeQRCode` → `validarQrCodeDaNfce`, `normalizeNFCeName` →
  `normalizarNomeDaNfce`, `dedupeKeyNFCe` → `chaveDeDeduplicacaoDaNfce`,
  `normalizeNFCeUrl` → `normalizarUrlDaNfce`, `parseBrazilianNumber` →
  `converterNumeroBrasileiro`, `stripHtml` → `removerHtml`, `accumulateByName` →
  `acumularPorNome`, `dedupeByKey` → `deduplicarPorChave`, `cacheNormalization` →
  `cachearNormalizacao`, `lookupNormalized` → `buscarNormalizacao`.
- **Tipos:** `NFCeProduct` → `ProdutoDaNfce`, `NFCeDocument` → `DocumentoDaNfce`,
  `NFcEMatch` → `CorrespondenciaDaNfce`, `NFCeData` → `DadosDaNfce`,
  `NFCeValidationResult` → `ResultadoDaValidacaoDaNfce`, `NFCeLookupResult` →
  `ResultadoDaConsultaDaNfce`, `NFCeImportBatch` → `LoteDeImportacaoDaNfce`,
  `ParseResult` → `ResultadoDaAnalise`, `ParserWarning` → `AvisoDaAnalise`,
  `NormalizationCacheEntry` → `EntradaDoCacheDeNormalizacao`, `NfceDiagnostic` →
  `DiagnosticoDaNfce`.
- **Constantes:** `ACCESS_KEY_LENGTH` → `TAMANHO_DA_CHAVE_DE_ACESSO`, `API_ENDPOINT` →
  `ENDPOINT_DA_API`, `SEFAZ_HOST_RE` → `REGEX_DE_HOST_DA_SEFAZ`, `UF_IBGE` →
  `UFS_DO_IBGE`, `UF_NAMES` → `NOMES_DAS_UFS`.
- **DRY:** `FALLBACK_CATEGORY` (cópia local no `nfce`) deixou de existir — o módulo
  importa `CATEGORIA_DE_RESERVA` de `categorizacao/categorizador.ts`.
- **Persistidos mantidos (fase 14):** `accessKey`, `state`, `stateName`, `qrUrl`,
  `purchaseDate`, `storeName`, `totalValue`, `importedAt`, `itemCount`, `updatedAt`,
  `batchId`, `createdAt`, `itemIds`, `isDuplicate`, `existing`, `existingItemCount`,
  `hitCount`, `cachedAt`, `name`, `qty`, `price`, `totalPrice`, `items`, `kind`,
  `error`, `message`, `type`, `data`, `raw`, `url` — o `DocumentoDaNfce` e o
  `LoteDeImportacaoDaNfce` são gravados no `localStorage`/Firestore.
- **NFC-e é sigla** (lista fechada §2): os tipos levam `DaNfce` como sufixo.
- **Lição:** renomear chave de objeto (`kind:` → `tipo:`) sem renomear o acesso
  (`.kind`) quebra o tipo — o compilador acusa. E `import type`/`new Set()` não podem
  ser tocados por renome de identificador: `type` e `new` são palavras-chave. O
  codemod de locais precisou tratar interpolação de template string como código.

### Fase 6 — offline → `foraLinha/` (✅ 20/10/2026)

- **Pasta/arquivos:** `services/offline/` → `services/foraLinha/`; 14 arquivos de código
  + 16 de teste renomeados: `broadcast.ts` → `difusao.ts`, `connection.ts` → `conexao.ts`,
  `featureFlags.ts` → `bandeirasDeFuncionalidade.ts`, `health.ts` → `saude.ts`,
  `integrity.ts` → `integridade.ts`, `metrics.ts` → `metricas.ts`, `queue.ts` → `fila.ts`,
  `reconciliation.ts` → `reconciliacao.ts`, `replay.ts` → `reproducao.ts`,
  `serializer.ts` → `serializador.ts`, `storage.ts` → `armazenamento.ts`,
  `types.ts` → `tipos.ts`, `writeThrough.ts` → `escritaNoFirestore.ts`.
- **Ponto único de escrita:** `writeThrough(caminho, operacao, dados, directWrite, options)`
  → `escreverNoFirestore({caminho, operacao, dados, escritaDireta, prioridade,
  chaveDeDeduplicacao, grupoDeOrdenacao, deveEnfileirarNoErro})`. As 33 chamadas
  foram migradas; o callback de escrita direta virou campo do objeto.
- **Funções:** `enqueueWrite` → `enfileirarEscrita`, `dequeueNext` → `desenfileirarProxima`,
  `completeWrite` → `concluirEscrita`, `failWrite` → `falharEscrita`, `getPendingCount` →
  `obterQuantidadeDePendentes`, `recordWriteEvent` → `registrarEventoDeEscrita`,
  `broadcastWrite` → `difundirEscrita`, `onBroadcast` → `aoReceberDifusao`,
  `getConnectionState` → `obterEstadoDaConexao`, `probeConnection` → `verificarConexao`,
  `detectAndReconcile` → `detectarEReconciliar`, `markIncrement` → `marcarIncremento`,
  `markTimestamp` → `marcarInstante`, `saveWrite` → `salvarEscrita`,
  `setupMultiTabCoordination` → `configurarCoordenacaoEntreAbas`.
- **Tipos:** `WriteOperation` → `OperacaoDeEscrita`, `WriteEvent` → `EventoDeEscrita`,
  `WriteMetricsSnapshot` → `InstantaneoDeMetricasDeEscrita`, `ConnectionState` →
  `EstadoDaConexao`, `SyncState` → `EstadoDeSincronizacao`, `ConflictInfo` →
  `InformacaoDeConflito`, `OfflineQueueConfig` → `ConfiguracaoDaFilaOffline`.
- **Bandeiras:** as 9 chaves `ENABLE_*` viraram `HABILITAR_*` (`ENABLE_OFFLINE_QUEUE` →
  `HABILITAR_FILA_OFFLINE`, `ENABLE_SEMANTIC_PIPELINE` → `HABILITAR_PIPELINE_SEMANTICO`,
  etc.). São chaves de registry (não persistidas); os dois registros continuam
  separados — semântico (3) e offline (6).
- **Persistidos mantidos (fase 14):** os valores de `WriteOperationStatus`
  (`'pending' | 'processing' | 'completed' | 'failed' | 'dead'`),
  `WriteOperationKind` (`'setDoc' | 'updateDoc' | 'deleteDoc' | 'writeBatch'`),
  `WriteOperationPriority` (`'critical' | 'high' | 'medium' | 'low'`) e os campos de
  `OperacaoDeEscrita` gravados no IndexedDB (`id`, `path`, `operation`, `data`,
  `priority`, `status`, `createdAt`, `attemptCount`, `maxAttempts`, `roomId`…).
- **Código morto removido:** o histórico de revisões do dicionário e a hidratação L2
  dependiam de `ENABLE_REVISION_HISTORY`/`ENABLE_HYDRATION_ON_BOOT`, bandeiras que
  não existiam em nenhum registro (morreram na fase 4 com a IA) — as guardas sempre
  retornavam `false`. **Correção (auditoria de 20/10/2026):** foram removidas **as
  guardas**, não o código inteiro. `hidratarEntradasPrincipais` sobrevive e passou a
  funcionar de fato (antes devolvia `[]` sempre), e `EntradaDoDicionarioSemantico.revision`
  / `InstantaneaDaRevisao` continuam declarados em `semantico/tipos.ts` — mas nada
  os escreve ou lê. Registrado em §11 do AGENTS.md como pendência da fase 13.
- **Lição:** converter 30+ chamadas de assinatura posicional para objeto não é
  seguro por regex — o casamento de parênteses precisa respeitar strings e templates,
  e a busca da próxima ocorrência não pode recair na chamada já convertida. O
  compilador é o oráculo: `Expected 1 arguments, but got 5` apontando cada chamada
  que sobrou.

### Auditoria das fases 0–6 (✅ 20/10/2026)

- **Escopo:** revisão das 9 fases concluídas, buscando erro de lógica introduzido
  por codemod e requisito do AGENTS.md não cumprido.
- **Achado 1 — cobertura perdida:** a remoção da IA (fase 4, `9ada95e`) apagou
  `fase5/6/7/8.test.ts` (1.716 linhas, 174 testes). Parte deles cobria código que
  **sobreviveu** — 15 funções em produção ficaram sem nenhum teste
  (`removerAcentos`, `removerCaracteresInvisiveis`, `recolherEspacosEmBranco`,
  `ehEan`, `buscarNoFirestore`, `buscarNoFirestorePorEan`,
  `atualizarOuInserirNoFirestore`, `obterRelatorioSemantico`,
  `obterFingerprintsPrincipais`, `obterCategoriasDeReservaPrincipais`,
  `obterTempoMedioDeBusca`, `obterContagemDeEscaladasDeConfianca`,
  `obterContagemDeDivergencias`, `obterTaxaDeAcertoDaCamada1`,
  `obterCrescimentoDoDicionario`).
  **Restaurado** em 5 arquivos novos, sem trazer de volta nada da IA:
  `semantico/__tests__/utilitariosDeTexto.test.ts` (11),
  `semantico/__tests__/dicionario.test.ts` (15),
  `semantico/__tests__/repositorio.test.ts` (16),
  `semantico/__tests__/metricas.test.ts` (14),
  `semantico/__tests__/deduplicacao.test.ts` (7) — 63 testes.
- **Achado 4 — gravador sem teste unitário:** `enriquecerItemDoDicionario`
  (`semantico/gravacaoDeRetorno.ts`) sobreviveu à remoção da IA sem teste próprio —
  só havia cobertura de integração. Como a fase 6 mudou justamente o contrato de
  escrita que ele consome, o teste foi reescrito no formato novo
  (`semantico/__tests__/gravacaoDeRetorno.test.ts`, 14 testes): caminho do item,
  operação, prioridade, chave de deduplicação, payload só com campos semânticos,
  incremento de `semanticVersion`, e as três recusas (sem mudanças, item já
  enriquecido, item resolvido financeiramente). O teste deletado em 2026 tinha
  `it.skip` para o caso `semanticVersion` já existente — esse caminho é hoje
  **rejeitado pela guarda** ("item already enriched"), e o teste novo afirma o
  comportamento real em vez de reintroduzir o `skip`.
- **Achado 5 — flaky de performance de `parseList`:** a asserção de tempo de parede
  media a **compilação do JIT** (≈320ms do custo total) numa única amostra,
  oscilando entre ≈210ms (máquina livre) e mais de 2s (suíte completa carregada) —
  reprovava de forma intermitente. Corrigido no mesmo espírito do limite de 250ms
  adotado na fase 0 para `detectItemSegments`: **aquecimento (JIT) + menor de 3
  amostras**, com limite de 1500ms (~7x o tempo estável isolado de ≈210ms). O teste
  continua reprovando uma regressão de ordem de grandeza e deixou de variar com a
  máquina — validado em 3 suítes completas consecutivas, inclusive uma com a CPU a
  93% de uso.
- **Achado 2 — comentários em inglês:** a regra contínua §1.8 (comentários, JSDoc e
  descrições de teste em PT-BR) **não fora cumprida nas fases 5 e 6**. 61 comentários
  e JSDoc ainda em inglês nos domínios `foraLinha` e `nfce` foram traducidos
  (`Chaos Scenarios` → `Cenários de caos`, `Helpers` → `Auxiliares`,
  `Semantic Normalization Cache` → `Cache de Normalização Semântica`, etc.).
- **Achado 3 — documentação imprecisa:** o AGENTS.md afirmava que o código morto da
  fase 6 havia sido removido; na verdade só as guardas foram removidas. Corrigido
  em §11 e §5.
- **Verificado e sem ação:** o mock de `escreverNoFirestore` que devolve `undefined`
  em `nfce/__tests__/fluxoDeReconciliacao.test.ts` é **pré-existente** (verificado no
  commit da fase 3) — o `TypeError` é engolido pelo `Promise.allSettled` e
  `touchRoom` nunca roda; registrado como pendência. A guarda semântica
  (`financeiro/guardaSemantica.ts`), invariante financeira crítica, está bem coberta
  por `caosDaGuardaSemantica.test.ts`, `edicaoManualFinanceira.test.ts` e
  `runtimeSemanticoPontaAPonta.test.ts`.
- **Lição:** quando um codemod apaga um arquivo de teste junto com o código, a
  mensagem do commit precisa dizer **o que o teste cobria além do código removido** —
  a auditoria de fases passa a ser a única forma de recuperar a cobertura.

### Fase 7 — ean / análises (✅ 20/10/2026)

- **Nova pasta `services/ean/`:** `constantes.ts` (`PADRAO_DE_EAN`,
  `PADRAO_DE_EAN_NO_INICIO`, `PADRAO_SOMENTE_DIGITOS`), `extracao.ts`
  (`extrairEan`, `removerEanDoInicio`, `removerEanDoTexto`), `sanitizacaoDeNome.ts`
  (`sanitizarNomeDeProduto`) e `busca.ts` (`buscarPorEan`). O termo `ean` é da
  lista fechada (§2) e **não** foi traduzido.
- **Nova pasta `services/analises/`:** `calculos.ts` (`calcularSubtotalDoItem`,
  `calcularEstatisticasDaLista`, `agruparItensPorCategoria`,
  `gerarRelatorioPorCategoria`), `exportacao.ts` (`exportarListaDeComprasEmPdf`,
  `exportarHistoricoEmPdf`) e `tipos.ts` (`GrupoDeItensPorCategoria`,
  `ItemParaRelatorio`).
- **Renomes:** `services/ExportService.ts` → `analises/exportacao.ts`
  (`exportShoppingListPDF` → `exportarListaDeComprasEmPdf`, `exportHistoryPDF`
  → `exportarHistoricoEmPdf`) · `utils/sanitizeProductName.ts` →
  `ean/sanitizacaoDeNome.ts` (`sanitizeProductName` → `sanitizarNomeDeProduto`) ·
  `utils/data/guessCategory.ts` → `categorizacao/chaveDeCategoria.ts`
  (`categoryKey` → `chaveDeCategoria`) · `extractEan` → `extrairEan` ·
  `removeLeadingEan` → `removerEanDoInicio` · `buscarPorEan` (vinha do dicionário
  semântico) → `ean/busca.ts` · `semantico/dicionario.ts` passou a expor
  `buscarNaCamadaL1PorEan` e `promoverEntradaParaCamadaL1`.
- **DRY — padrão de EAN (6 → 1):** `/^\d{8,14}$/` estava replicado em
  `semantico/constantes.ts`, `semantico/utilitariosDeTexto.ts`,
  `nfce/analisarHtmlDaNfce.ts`, `nfce/converterItensDaNfce.ts` e
  `nfce/normalizarNomeDaNfce.ts` (mais a variante `^\d{8,14}\s+` em
  `utils/sanitizeProductName.ts`). Agora há um só, em `ean/constantes.ts`.
- **DRY — cálculo do subtotal (4 → 1):** o cálculo de `spent`/`projected` estava
  replicado em `useShoppingListStats` (dois blocos), `ExportService` (dois
  blocos) e no `exportHistoryPDF`. As cópias **divergiam**: o `ExportService`
  exigia `totalPrice >= 0` e o `useShoppingListStats` não — um item com total
  negativo mostrava **total diferente no PDF e na tela**. A fonte única
  (`analises/calculos.ts`) adota a regra da invariante do domínio
  (`sanePrecoTotal` rejeita total negativo), então a **tela** é que estava errada.
- **Código morto removido:** `guessCategory` + `CATEGORY_DICTIONARY` (~200 linhas
  de motor de categorização que nunca entrou em produção) · `ehEan` (só o teste
  consumia) · o campo `ParsedItem.ean` (gravado pelo conversor da NFC-e, lido por
  ninguém) · `src/servicos/categorizacao/` e `src/servicos/ean/sanitizacaoDeNome.ts` (movidos).
- **Dependência de rede removida dos testes:** 4 arquivos de teste usavam a
  fronteira real do Firestore, contra o AGENTS §10 ("nunca depender de ambiente
  online"). `semantico.test.ts` gastava 7,3s esperando a rede; com o mock,
  34ms. Mesma correção em `integracao.test.ts` (9,8s → 29ms),
  `conversorDaNfce.test.ts` (8,8s → 116ms) e `destrutivoDaNfce.test.ts`
  (9,5s → 325ms).
- **Dívida da fase 5 quitada:** `normalizarNomeDaNfce.ts` e
  `converterItensDaNfce.ts` ainda tinham internos em inglês (`ACRONYMS`,
  `UNIT_MAP`, `isInvisible`, `stripNoise`, `capitalizeToken`, `lo`/`hi`/`ch`…);
  renomeados para PT-BR conforme o §1.8 ("um domínio nasce limpo").
- **Lição:** duas normalizações de nome com semânticas diferentes
  (`chaveDeCategoria` e `normalizarChave`) só podem ser unificadas com janela de
  migração — a chave do mapa de preferências já gravado no Firestore mudaria.

### Fase 8 — biblioteca / contextos (✅ 20/10/2026)

- **Pastas:** `src/lib/` → `src/biblioteca/` (init do Firebase, auth, parser,
  utilitários de lote) · `src/contexts/` → `src/contextos/` (avisos,
  integridade de sessão) · `src/utils/` → `src/utilitarios/` (datas,
  armazenamento, formatação, validação).
- **Arquivos renomeados:** `firebase.ts` · `firebaseUtils.ts` →
  `utilitariosDoFirebase.ts` · `authContext.ts` → `contextoDeAutenticacao.ts` ·
  `authProvider.tsx` → `provedorDeAutenticacao.tsx` · `useAuth.ts` →
  `useAutenticacao.ts` · `batchUtils.ts` → `utilitariosDeLote.ts` ·
  `detectItemSegments.ts` → `detectarSegmentosDeItem.ts` · `parseSimpleList.ts`
  → `analisarListaDeCompras.ts` · `qtySuggestion.ts` →
  `sugestaoDeQuantidade.ts` · `textUtils.ts` → `utilitariosDeTexto.ts` ·
  `utils.ts` → `utilitarios/classes.ts` · `TopToastContext.tsx` →
  `ContextoDeAvisoSuperior.tsx` · `SessionIntegrityContext.tsx` →
  `ContextoDeIntegridadeDeSessao.tsx` · `date.ts` → `utilitarios/tempo.ts` ·
  `lazyWithRetry.ts` → `carregarPreguiçosamente.ts` · `storage.ts` →
  `utilitarios/armazenamento.ts` · `formatting/dateUtils.ts` →
  `formatacao/mes.ts` · `formatting/formatCurrency.ts` → `formatacao/moeda.ts` ·
  `validation/validateItemName.ts` → `validacao/nomeDoItem.ts` ·
  `validation/firestorePayloadValidator.ts` → `validacao/payloadDoItem.ts`.
- **Símbolos em PT-BR (40+):** `parseList` → `analisarLista` · `ParsedItem` →
  `ItemAnalisado` · `detectItemSegments` → `detectarSegmentosDeItem` ·
  `ItemSegment` → `SegmentoDeItem` · `executeChunkedBatch` →
  `executarLoteEmPartes` · `touchRoom` → `marcarSalaAtiva` · `getDb` →
  `obterFirestore` · `isFirebaseConfigured` → `firebaseEstaConfigurado` ·
  `normalizeForDedup` → `normalizarParaDeduplicar` · `toEpochMillis` →
  `paraMillisDeEpoch` · `getCurrentMonthKey` → `obterChaveDoMesAtual` ·
  `formatBRL` → `formatarMoeda` · `createItemPayload` → `criarPayloadDoItem` ·
  `validateFinancialItem` → `validarItemFinanceiro` · `storage` →
  `armazenamento` · `TopToastProvider` → `ProvedorDeAvisoSuperior` ·
  `SessionIntegrityProvider` → `ProvedorDeIntegridadeDeSessao` · e mais.
- **Hooks mantêm o prefixo `use`** (`useAutenticacao`, `useAvisoSuperior`,
  `useIntegridadeDeSessao`): o AGENTS §2 define "camelCase com `use`" e a regra
  `react-hooks/rules-of-hooks` do ESLint exige o prefixo — renomear para `usar*`
  quebra a regra.
- **Armadilha do `eslint.config.js`:** 4 regras de `no-restricted-imports`
  apontavam para `@/lib/firebase` e `@/lib/firebaseUtils` por **caminho literal**.
  Renomear a pasta sem atualizar o config faria a proteção do §3.1 sumir em
  silêncio — o ESLint não acusa erro para caminho inexistente. As mensagens
  (em inglês) também foram traduzidas.
- **Código morto removido:** `updateItemPayload`, `migrateItemPayload` e
  `ItemUpdatePayload` (~95 linhas de `payloadDoItem.ts`) · `app`,
  `getAuthInstance`, `isFirebaseReady` (`firebase.ts`) · `clearTouchCache` ·
  `invalidarIndiceDeQuantidade` · o mapa `KEYS` do armazenamento (4 chaves nunca
  usadas e a quinta — `MONTH` — era consumida com a chave errada, gravando em
  `localStorage["MONTH"]` em vez de `localStorage["shopping:lastMonth"]`).
- **Tipo duplicado unificado (§11):** `ItemParseadoComSituacao`
  (`servicos/semantico/preparacao/tipos.ts`) e `ItemAnalisado`
  (`biblioteca/analisarListaDeCompras.ts`) eram a mesma forma — o canônico
  passou a ser `ItemAnalisado`, e a preparação semântica o reusa.
- **Testes em PT-BR:** as 41 descrições de `it()`/`describe()` do detetor de
  segmentos estavam 100% em inglês; traduzidas (AGENTS §10).
- **Lição:** um replace por string troca só a **primeira** ocorrência — num
  codemod de renome é preciso replace global. E `ref:` é substring de `Pref:`:
  um replace cego renomeia campos que nada têm a ver.

### Fase 10 — componentes (✅ 20/10/2026)

- **Estrutura (§3.5):** 32 pastas PascalCase em PT-BR, uma por componente, e o
  arquivo com o nome da pasta. 11 componentes que estavam soltos na raiz de
  `src/componentes/` viraram pastas próprias.
- **Renomes de componente:** `ShoppingApp` → `AplicacaoDeCompras` (a raiz
  orquestradora, como o §3 pede) · `Header` → `Cabecalho` · `AppSidebar` →
  `BarraLateral` · `ItemRow` → `LinhaDeItem` · `EmptyState` → `EstadoVazio` ·
  `MonthPickerDialog` → `DialogoDeMes` · `ShareRoomDialog` →
  `DialogoDeCompartilhamento` · `NFCeScanner` → `ScannerDeNfce` ·
  `HomeDashboard` → `PainelInicial` · `YearSummary` → `ResumoDoAno` ·
  `SettingsPanel` → `PainelDeConfiguracoes` · `SyncIndicator` →
  `IndicadorDeSincronizacao` · `FinancialReport` → `RelatorioFinanceiro` ·
  `UpdateOverlay` → `SobreposicaoDeAtualizacao` · `UpdateSuccessToast` →
  `AvisoDeAtualizacaoConcluida` · `ErrorBoundary` → `LimiteDeErro` · e os
  modais (`ModalDeImportacao`, `ModalDeNomeDeExibicao`, `ModalDePreviaEmLote`,
  `ModalDeSessaoEncerrada`, `ModalDeItensDeImpulso`).
- **Props:** 35 tipos `XProps` → `PropsDoX` / `PropsDaX`.
- **Arquivos que não são de componente:** `ItemRow/categoriesEqual.ts` foi para
  `services/analises/comparacaoDeCategorias.ts` (regra de comparação, não UI) e
  `useSyncStatus.ts` para `ganchos/ui/useStatusDeSincronizacao.ts` (é um hook).
- **Unificação dos toasts (§11):** o projeto tinha 4 mecanismos — o
  `ContextoDeAvisoSuperior` (o motor), a casca `useFeedback`, o
  `useAvisoDeFeedback` (cujo estado de toast **nunca era renderizado**) e a
  família shadcn `use-toast`/`toaster`/`toast` — mais o `sonner`, montado no
  `App.tsx` e nunca chamado. Agora há **um só**. Removidos
  `ui/use-toast.ts`, `ui/toaster.tsx`, `ui/toast.tsx`, `ui/sonner.tsx`,
  `ganchos/ui/useAvisoDeFeedback.ts` e a dependência `sonner` do `package.json`.
  As chamadas no formato shadcn `{title, description, variant}` viraram
  `showToast(mensagem, tipo, duracao)`, que é a assinatura do contexto.
- **A armadilha do `eslint.config.js`:** a exceção que libera
  `AplicacaoDeCompras` a escrever direto no Firestore é referenciada por
  **caminho literal**. Sem atualizar o config, a regra do §3.1 sumiria em
  silêncio — o mesmo mecanismo do `@/lib/firebase` na fase 8.
- **Duplicata NFC-e:** resolvida na fase 9 (remoção da implementação morta
  `ingestNFCe`); a fonte única é `services/nfce/reconciliarListaComNfce.ts`.

### Fase 11 — páginas / app (✅ 20/10/2026)

- **Pastas e arquivos:** `src/pages/` → `src/paginas/` (`Index.tsx` →
  `PaginaDeEntrada.tsx`, `JoinRoomPage.tsx` → `PaginaDeEntradaNaSala.tsx`,
  `FinalizePage.tsx` → `PaginaDeFinalizarMes.tsx`, `NotFound.tsx` →
  `PaginaNaoEncontrada.tsx`, teste em `paginas/__tests__/`) ·
  `src/types.ts` → `src/tipos.ts` · `src/constants/` → `src/constantes/`
  (`categories.ts` → `categorias.ts`) · `src/styles/` → `src/estilos/` ·
  `src/test/setup.ts` → `src/test/configuracao.ts` (com o `vitest.config.ts`
  atualizado).
- **CSS globais consolidados:** os 3 arquivos soltos viraram `src/estilos/`:
  `tema.css` (a entrada do Tailwind, antes `src/index.css`), `reposicao.css`
  (o reset, antes `src/styles/global.css`) e o `src/App.css` — que só tinha um
  comentário — foi apagado.
- **Tipos globais renomeados:** `Category` → `Categoria` · `ShoppingStats` →
  `EstatisticasDaLista` · `HistoryRecord` → `RegistroDoHistorico` ·
  `AddItemResult` → `ResultadoDaAdicao` · `CategoryReport` →
  `RelatorioDeCategoria` · `HistoryItem` → `ItemDoHistorico` · `YearSummary` →
  `ResumoDoAno` · `WritePayload` → `PayloadDeEscrita` · `EnrichmentPayload` →
  `PayloadDeEnriquecimento` · `ItemStatus` → `StatusDoItem`.
- **`Item` foi mantido:** é a grafia correta em português ("um item de
  cozinha"), apesar de ser uma palavra inglesa em origem. Registrado como
  decisão na lista fechada do §2.
- **Valores de enum não persistidos traduzidos:** o estado da entrada na sala
  (`firebase_loading | loading | success | error | idle` →
  `carregandoFirebase | carregando | sucesso | erro | ocioso`).
- **Não renomeados de propósito:** os valores persistidos (`pending`,
  `bought`, `skip`, `kind: 'added' | 'merged'`) e os campos dos tipos
  computados que usam os mesmos nomes dos persistidos (`spent`, `projected`,
  `name`, `color`) — renomear só um lado criaria dois vocabulários para o
  mesmo conceito. Vão na fase 14, junto com o adaptador e a migração.
- **Vocabulário do aviso traduzido** (`TipoDeAviso`): `success | error |
  warning | info` → `sucesso | erro | aviso | informacao`. As classes do CSS
  módulo (`ContextoDeAvisoSuperior.module.css`) accompanyam o tipo. Só o
  conjunto do aviso foi tocado — os `"error"`/`"success"` de outras famílias
  (`kind` da escrita, `kind` da adição) são vocabulários distintos e ficam
  para a fase 14.
- **Pastas raiz movidas** (§3): `src/services/` → `src/servicos/` e
  `src/components/` → `src/componentes/` — 234 imports por alias reescritos,
  sem nenhum import relativo quebrado. Os 16 primitivos shadcn mudaram só de
  caminho, não de conteúdo (§8.12).
- **`components.json` (config do CLI do shadcn) atualizado:** estava defasado
  desde a fase 8 (`@/lib/utils`, `@/lib`, `@/hooks` e `src/index.css` não
  existem mais). Agora aponta para `@/componentes`, `@/utilitarios/classes`,
  `@/biblioteca`, `@/ganchos` e `src/estilos/tema.css`.
- **A raiz de `servicos/` ficou só com pastas de domínio:** o
  `src/servicos/roomCleanup.service.ts` virou
  `src/servicos/salas/limpezaDaSala.ts`, com os identificadores traduzidos
  (`cascadeDeleteRoom` → `excluirSalaEmCascata`, `CascadeDeleteResult` →
  `ResultadoDaExclusaoEmCascata`, `success`/`error` → `sucesso`/`erro`,
  `listId` → `idDaSala`).

### Fase 12 — exceções estruturadas (item 1, ✅ 21/10/2026)

- **Novo termo na lista fechada:** `degradação` — a operação continua, mas um
  recurso opcional falhou (cache indisponível, listener que quebrou, cota do
  armazenamento local). É o contraponto da falha: a falha vira exceção, a
  degradação vira registro.
- **Nova utility:** `src/utilitarios/registroDeDegradacao.ts`, com
  `registrarDegradacao({ modulo, mensagem, causa, chave })`. A pasta
  `utilitarios/` foi escolhida porque é folha: `servicos/`, `biblioteca/` e
  `ganchos/` já importam dela, e nada precisa importar de volta.
- **`chave` (opcional):** registra a degradação **uma vez por chave**. É
  obrigatório nos laços — o frame de câmera e o poll do agendador repetiriam
  o mesmo aviso dezenas de vezes por segundo.
- **Os 14 `catch` vazios foram eliminados:** `biblioteca/firebase.ts` (3),
  `ganchos/ui/useScannerDeNfce.ts` (5), `servicos/foraLinha/conexao.ts` (1),
  `servicos/foraLinha/difusao.ts` (2), `servicos/foraLinha/reproducao.ts`
  (1), `servicos/nfce/converterItensDaNfce.ts` (1),
  `servicos/semantico/dicionario.ts` (1), `utilitarios/armazenamento.ts` (2).
  Mais 2 silenciosos: `ganchos/nucleo/usePosseDaSala.ts` e
  `ganchos/itens/useOperacoesDoItem.ts`.
- **Nenhum comportamento de fluxo mudou:** onde a operação continuava,
  continua. A degradação é registrada, não lançada — o isolamento dos
  listeners e observadores continua valendo (o teste do observador do
  dicionário prova isso e agora exige o registro).
- **Os `return null` foram classificados um a um:** **ausência legítima**
  (o `null` é a resposta, e o tipo já declara `| null`) — nada mudou;
  **falha mascarada de "não existe"** — agora lança `ErroDePersistencia`:
  `servicos/semantico/repositorio.ts` (as 2 buscas) e
  `servicos/semantico/mapeamentosDeProduto.ts`. O domínio passa a distinguir
  o dicionário vazio da consulta que não deu certo.
- **As strings de diagnóstico foram traduzidas** em 3 vocabulários
  separados: as 29 métricas do domínio semântico (`lookup:hit:l1` →
  `consulta:acerto:l1`), os motivos da guarda semântica e os motivos e tipos
  do reconciliador offline (`no_conflict` → `sem_conflito`). Os enums
  **persistidos** (`MotivoDoAjuste`, `ConfiancaFinanceira`, o `kind` da
  escrita e da adição) ficaram em inglês: vão na fase 14.

### Fase 13 — remoção de código órfão (✅ 21/10/2026)

- **28 exports mortos removidos** (a lista do §11 do AGENTS.md mais 22 que
  não estavam registrados). O detector cruza: importado por algum arquivo,
  usado dentro do próprio arquivo e importado dinamicamente.
- **Dois módulos inteiros saíram:** `servicos/semantico/listaAtiva.ts`
  (write-only — o único leitor era um export órfão) e
  `servicos/foraLinha/index.ts` (o barrel re-exportava ~100 símbolos para 2
  consumidores que usavam 1; os 3 passaram a importar direto do arquivo,
  como o resto do código já fazia).
- **O `ç` saiu de `carregarPreguiçosamente.ts`** → `carregarPreguizosamente.ts`
  (§2 proíbe acento e cedilha em identificadores, inclusive no nome do
  arquivo).

### Fase 14 — migração do schema persistido (✅ 21/10/2026)

- **O schema persistido tem nome e casa:** `src/servicos/persistencia/esquema.ts`
  é a fonte única (campos, coleções e valores de enum). O app **e** o script
  de migração importam o mesmo arquivo — sem cópia, sem divergência.
- **A tradução na fronteira (§3.4):** `traducao.ts` traduz os campos e os
  valores; `firestore.ts` reexporta o SDK e troca só `setDoc`, `updateDoc` e
  `writeBatch` (a escrita traduz pelo caminho do `ref`); `leitura.ts` expõe
  `dadosDoDocumento` / `dadosDosDocumentos` (a leitura é explícita, para o
  tipo do documento continuar exato).
- **Durante a janela o app grava o nome novo e lê os dois** (o novo tem
  prioridade; o antigo é o plano B). As rules aceitam os dois esquemas.
- **As coleções mudam por último:** trocar `items` → `itens` antes quebraria
  as versões antigas do PWA em cache. A ordem é: rules → app → script → (2
  semanas) → coleções → rules definitivas.
- **O script** (`scripts/migracao/migrar.mjs`, com `firebase-admin`) simula
  por padrão e só grava com `--apply`; o backup sai em `backup/` (ignorado
  pelo git).

### Fase 9 — ganchos (✅ 20/10/2026)

- **Pastas:** `src/hooks/` → `src/ganchos/`; `core/` → `nucleo/`, `items/` →
  `itens/`, `templates/` → `modelos/`, `computed/` → `calculados/`. A pasta
  `firebase/` foi **eliminada**: continha um único arquivo
  (`useUserPreferences.ts`), que virou `itens/usePreferenciasDoUsuario.ts` — a
  lista de subpastas do §3 não a previa.
- **Arquivos:** `useShoppingList.ts` → `nucleo/useListaDeCompras.ts` ·
  `useFirebaseSync.ts` → `nucleo/useSincronizacaoFirebase.ts` ·
  `useRoomManagement.ts` → `nucleo/useGestaoDaSala.ts` · `useRoomOwnership.ts` →
  `nucleo/usePosseDaSala.ts` · `useDisplayName.ts` → `nucleo/useNomeDeExibicao.ts` ·
  `snapshotItems.ts` → `nucleo/comparacaoDeItens.ts` (não é hook: é um módulo
  puro de comparação) · `useItemOperations.ts` → `itens/useOperacoesDoItem.ts` ·
  `useCategoryManagement.ts` → `itens/useGestaoDeCategorias.ts` ·
  `useHistoryManagement.ts` → `modelos/useGestaoDoHistorico.ts` ·
  `useShoppingListStats.ts` → `calculados/useEstatisticasDaLista.ts` ·
  `useNFCeScanner.ts` → `ui/useScannerDeNfce.ts` · `useServiceWorkerUpdate.ts` →
  `ui/useAtualizacaoDoServiceWorker.ts` · `usePostUpdateToast.ts` →
  `ui/useAvisoDeAtualizacao.ts` · `useFeedbackToast.ts` → `ui/useAvisoDeFeedback.ts` ·
  `useQtySuggestion.ts` → `ui/useSugestaoDeQuantidade.ts`.
- **Hooks mantêm o prefixo `use`** (`useListaDeCompras`, `useGestaoDaSala`,
  `useOperacoesDoItem`…): o §2 define "camelCase com `use`" e a regra
  `react-hooks/rules-of-hooks` do ESLint exige o prefixo.
- **API pública do agregador renomeada:** `lista.sharedListId` →
  `lista.idDaSala`, `lista.stats` → `lista.estatisticas`, `lista.items` →
  `lista.itens` e mais 40 chaves, com os consumidores (componentes e páginas)
  atualizados. O tipo `ResultadoDaListaDeCompras` foi alinhado.
- **Código morto removido (~230 linhas):** `ingestNFCe` (~140 linhas
  inalcançáveis — a ingestão de NFC-e de produção é
  `services/nfce/reconciliarListaComNfce.ts`) · a API morta do `useFeedback` (o
  mapa `MESSAGES` com 40 strings das quais só 2 eram usadas, `showWarning`,
  `showLoading`, `dismissToast`, `startSync`, `endSync`, `messages`,
  `TipoDeFeedback`) · `limparNomeDeExibicao` · `clearCache` · `statusDaSala` ·
  `lista.estaSincronizando` (que era sempre `false`, porque quem o alterava
  eram `startSync`/`endSync`, sem consumidor).
- **Testes movidos para o componente que exercitam:** `item-row-memo.test.tsx` e
  `memo-leaf-render.test.tsx` moravam em `ganchos/nucleo/__tests__/` mas testam
  `ItemRow` e `CategorySection` — foram para `components/ItemRow/__tests__/` e
  `components/CategorySection/__tests__/`.
- **Contratos preservados:** os campos persistidos do documento da sala
  (`ownerId`, `customCategories`, `categorizationPreferences`) e a chave
  `"sharedListId"` do localStorage **não** foram renomeados — são contrato de
  dados (AGENTS §9; a migração de nomes é da fase 14). Só o identificador ficou
  em PT-BR.
- **Lições:** um rename global precisa distinguir **identificador** de
  **contrato persistido** — `ownerId` é o campo do Firestore, `idDoDono` seria o
  identificador. E a API do DOM (`localStorage.removeItem`) não pode ser
  renomeada junto com um método de mesmo nome do app (`removeItem` do item).

## 6. Como propor um nome novo

1. PT-BR, sem acento, segue o padrão do §1.
2. Confira a lista fechada (§2) — se o termo for inglês e não estiver nela, traduza.
3. Nome de arquivo/serviço: `camelCase` PT-BR; componente/pasta: `PascalCase`.
4. Em caso de dúvida, abra discussão antes de codar (veto do mantenedor vale).
