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
| `dark mode, build, dev/prod` | convenção universal de UI/entrega |

## 3. Contratos que **nunca** mudam de nome

- **Env vars:** `VITE_FIREBASE_*`, `GEMINI_API_KEY`, `VITE_GEMINI_ENABLED`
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

## 6. Como propor um nome novo

1. PT-BR, sem acento, segue o padrão do §1.
2. Confira a lista fechada (§2) — se o termo for inglês e não estiver nela, traduza.
3. Nome de arquivo/serviço: `camelCase` PT-BR; componente/pasta: `PascalCase`.
4. Em caso de dúvida, abra discussão antes de codar (veto do mantenedor vale).
