# Contrato — Sprint E3-5: Cache de leitura do histórico

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_4_US-17_JanelaRobustez.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Ler todo o histórico (`historico/{YYYY-MM}` de todos os meses) para construir as
observações de preço é caro (muitos documentos, muita banda). A **segunda abertura**
da lista não deve reler tudo — usa cache local com TTL/invalidação.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-18 | Cache local (IndexedDB via `foraLinha/armazenamento.ts`) das observações de preço por produto |
| US-18b | Chave: `precos:{produtoChave}:{escopo}:{cnpjOuCategoria}` |
| US-18c | TTL: 24 horas **ou** invalidação ao registrar nova nota na sala |
| US-18d | Hook `useEstatisticaDePreco` lê do cache; se miss/stale → busca no Firestore, atualiza cache |
| US-18e | Invalidação: `onSnapshot` em `salas/{sala}/historico` → limpa chaves afetadas |

**Fora de escopo:** serviço puro de estatística (US-14 a US-17 já prontos).

---

## 3. Modelo de dados (cache)

```ts
interface CacheDePreco {
  chave: string;                    // "precos:abc123:mesmaLoja:12345678000195"
  estatistica: EstatisticaDePreco;  // saída de US-14
  escopoUsado: string;              // "mesmaLoja" | "todasLojas" | "categoria"
  geradoEm: number;                 // epoch ms
  observacoesCount: number;         // para debug
}
```

Armazenamento: IndexedDB via `foraLinha/armazenamento.ts` (object store `precoCache`).

---

## 4. Comportamento exigido

### Hook `useEstatisticaDePreco(produtoChave, opcoes)`
1. Monta `cacheKey` a partir de `produtoChave + opcoes`.
2. Tenta ler do IndexedDB (`obterDoCache(cacheKey)`).
3. Se **hit** e `Date.now() - geradoEm < TTL (24h)` → retorna cacheado.
4. Se **miss** ou **stale** → busca no Firestore:
   - `query(historicoDaSala, where("notasFiscais", "array-contains", ...))` —
     ou lê todos os meses e filtra em memória (menos docs que itens).
   - Constrói `ObservacaoDePreco[]` a partir das notas.
   - Chama `calcularEstatisticaDePreco` (US-14..US-17).
   - Salva no cache (`salvarNoCache(cacheKey, estatistica)`).
5. Retorna `EstatisticaDePreco | null`.

### Invalidação
- `onSnapshot(salas/{sala}/historico)` no hook (ou serviço) → ao mudar,
  identifica quais `produtoChave` foram afetados (difícil) → **simplificação**:
  limpa **todo** o cache da sala (`limparCacheDaSala(salaId)`).
  - Aceitável: histórico muda pouco (notas por mês); cache reconstrói na próxima abertura.

---

## 5. Invariantes

- ✅ Cache **não** é fonte da verdade — Firestore é.
- ✅ TTL 24h garante frescor mesmo sem invalidação perfeita.
- ✅ Falha no cache (IndexedDB indisponível) → cai direto no Firestore, sem erro.
- ❌ Cache não guarda dados sensíveis além do que já está no histórico.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/foraLinha/armazenamento.ts` | object store `precoCache` + `obterDoCache`/`salvarNoCache`/`limparCacheDaSala` |
| `src/ganchos/calculados/useEstatisticaDePreco.ts` | **novo** — hook que orquestra cache + Firestore + serviço puro |
| `src/ganchos/calculados/__tests__/useEstatisticaDePreco.test.tsx` | **novo** — testes de cache hit/miss/stale/invalidação |
| `src/servicos/analises/estatisticaDePreco.ts` | exportar tipos para o hook |

**Não tocar:** `firestore.rules` (leitura de histórico já permitida), serviço puro (já pronto).

---

## 6. Critérios de aceite (testáveis)

1. Primeira chamada → busca Firestore, salva cache, retorna estatística.
2. Segunda chamada (mesmo hook, mesmo produto) → **hit**, retorna do cache (ms 단위 rápido).
3. Após 25h (mock `Date.now()`) → **stale**, busca Firestore, atualiza cache.
4. Registrar nova nota na sala → invalidação limpa cache → próxima chamada busca Firestore.
5. IndexedDB indisponível (mock falha) → cai no Firestore sem erro, sem cache.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(analises): cache de leitura do historico de precos`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Invalidação por sala limpa cache de produtos não afetados | Aceitável: histórico por sala é pequeno; reconstrução é rápida |
| IndexedDB cheio / quota excedida | `salvarNoCache` best-effort; falha silenciosa no cache, continua no Firestore |
| `onSnapshot` vaza listener | Hook cancela no `useEffect` cleanup; teste de desmontagem |