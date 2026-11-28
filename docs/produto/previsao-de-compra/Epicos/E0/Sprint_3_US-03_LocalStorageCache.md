# Contrato — Sprint E0-3: localStorage vira cache do anti-duplicata

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_2_US-02_MetadadosFirestore.md` e
> `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Hoje `nfce/registro.ts` usa `localStorage` como **fonte primária** do anti-duplicata:
- `saveRegistry`/`loadRegistry` guardam chaves de acesso já processadas
- `saveBatches`/`loadBatches` guardam lotes de itens por nota

Isso quebra a sincronização entre dispositivos: o celular sabe que a nota foi lida,
o notebook não sabe. O `localStorage` deve virar **cache local** — a fonte da verdade
é o Firestore (`historico/{mes}/notasFiscais[].chaveDeAcesso`).

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-03 | `loadRegistry`/`loadBatches` leem do **Firestore primeiro**; `localStorage` só como fallback/cache |
| US-03b | `saveRegistry`/`saveBatches` escrevem no **Firestore** (idempotente) e **também** no `localStorage` (cache) |
| US-03c | Reabrir o app em outro dispositivo → metadados da nota aparecem (vêm do Firestore) |
| US-03d | Nenhum teste depende só do `localStorage` |

**Fora de escopo:** UI, migração de dados antigos do `localStorage` (janela §14).

---

## 3. Modelo de dados

Firestore (já existe em `historico/{mes}/notasFiscais[]`):
- `chaveDeAcesso` — string (44 dígitos)
- `registradoEm` — Timestamp (server)

`localStorage` (cache, chaves existentes):
- `nfce:registry:{salaId}` → `{ [chaveDeAcesso]: { registradoEm: number } }`
- `nfce:batches:{salaId}` → `{ [chaveDeAcesso]: { itens: ItemDoHistorico[], registradoEm: number } }`

---

## 4. Comportamento exigido

### `loadRegistry(salaId)`
1. Tentar ler do Firestore: `historico/{mes}/notasFiscais` de todos os meses da sala,
   coletar `chaveDeAcesso` + `registradoEm`.
2. Se falhar (offline, permissão), ler do `localStorage` (cache).
3. Mesclar: Firestore vence; `localStorage` só preenche lacunas.
4. Retornar mapa unificado.

### `loadBatches(salaId)`
1. Mesma lógica: Firestore primeiro (itens estão em `notasFiscais[].itens`? Não —
   os itens da nota ficam no array da nota; o "batch" aqui é o que o `registry.ts`
   chama de lote de itens para reconciliação). **Decisão:** o batch não precisa
   ir para o Firestore — só o registry (chaves processadas). O batch continua
   no `localStorage` como cache de reconciliação.
2. Simplificação aceita: `loadBatches` continua lendo só do `localStorage`.
   O requisito "reabrir em outro dispositivo mostra metadados" é atendido pelo
   registry no Firestore.

### `saveRegistry(salaId, chaveDeAcesso)`
1. Gravar no Firestore: `historico/{mesAtual}/notasFiscais` com `arrayUnion` de
   `{ chaveDeAcesso, registradoEm: serverTimestamp() }`.
2. **Também** gravar no `localStorage` (cache).
3. Idempotente: mesma chave não duplica.

### `saveBatches(salaId, chaveDeAcesso, itens)`
1. Continua só no `localStorage` (cache de reconciliação).
2. Não bloqueia se `localStorage` cheio/degradado.

---

## 5. Invariantes

- ❌ Nenhuma escrita no Firestore fora de `escreverNoFirestore`.
- ❌ `localStorage` **nunca** é fonte primária — só cache/fallback.
- ✅ Offline-first: se Firestore indisponível, lê/escreve no `localStorage` e
   sincroniza quando volta (a fila offline `foraLinha/` já faz isso).
- ✅ Falha no Firestore → degradação + continua no `localStorage`.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/nfce/registro.ts` | `loadRegistry`/`saveRegistry` leem/gravam Firestore + localStorage |
| `src/servicos/nfce/comprasPreservadas.ts` | se usa registry, passa a usar o novo |
| `src/servicos/foraLinha/escritaNoFirestore.ts` | fila offline já cobre; confirmar que `registry` entra na fila |
| `src/servicos/nfce/__tests__/registro.test.ts` | testes de leitura/escrita dual |
| `src/servicos/nfce/__tests__/registroOffline.test.ts` | **novo** — offline: localStorage só |

**Não tocar:** `firestore.rules` (registry usa caminho do histórico, já coberto),
UI, hooks.

---

## 7. Critérios de aceite (testáveis)

1. `loadRegistry` em dispositivo A (online) → lê do Firestore, ignora `localStorage`.
2. `loadRegistry` em dispositivo B (mesma sala, online) → **mesmo resultado** (Firestore).
3. `loadRegistry` offline → lê do `localStorage`, degradação registrada.
4. `saveRegistry` → grava no Firestore **e** no `localStorage`.
5. Registrar nota no dispositivo A → dispositivo B vê a chave no registry (sem reload).
6. Nenhum teste do registry assume `localStorage` como única fonte.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(nfce): registry anti-duplicata no Firestore com cache local`. PR para `dev`.

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| `historico/{mes}` cresce muito (muitos meses) | `loadRegistry` pode ler só últimos 3 meses + cache; histórico completo só sob demanda |
| Conflito de `arrayUnion` concorrente | Firestore `arrayUnion` é atômico e idempotente; mesma chave não duplica |
| `localStorage` cheio (5MB) | `saveRegistry` no `localStorage` é best-effort; falha silenciosa só no cache |