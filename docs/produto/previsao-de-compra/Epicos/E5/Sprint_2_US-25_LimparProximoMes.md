# Contrato — Sprint E5-2: "Limpar para o próximo mês"

> Ler junto com `../../00-VISOA.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_1_US-24_RepetirLista.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Alternativa a "Repetir": o usuário quer **zerar a lista atual** e começar do zero,
mantendo só os nomes e categorias (para não ter que digitar de novo).

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-25 | Botão "Limpar para o próximo mês" no `PaginaDeFinalizarMes` (após fechar) |
| US-25b | Confirmação modal: "Zerar quantidades, preços e status? Nomes e categorias serão mantidos." |
| US-25c | Ação: para cada item na lista viva → `qty=1`, `price=0`, `totalPrice=0`, `status="pending"`, `financialIntegrity="OK"`, `versaoEdicao++` |
| US-25d | `name` e `categoryId` **intocados** |
| US-25e | Escrita em lote via `escreverNoFirestore` (`writeBatch` no ponto único) |
| US-25f | Toast: "Lista limpa para o próximo mês (X itens preservados)" |

**Fora de escopo:** "Repetir" (US-24), fechamento existente (US-26).

---

## 3. Comportamento exigido

1. **Botão** "Limpar para o próximo mês" no `PaginaDeFinalizarMes` (após fechar),
   ao lado de "Repetir esta lista".
2. Click → `DialogConfirmacao` (reutiliza componente existente) com texto:
   > "Zerar quantidades, preços e status dos itens? Nomes e categorias serão mantidos."
   - "Cancelar" / "Limpar".
3. Ao confirmar:
   - Lê lista viva atual (`salas/{sala}/items`).
   - Para cada item: monta patch `{ qty: 1, price: 0, totalPrice: 0, status: "pending", financialIntegrity: "OK", versaoEdicao: item.versaoEdicao + 1 }`.
   - `escreverNoFirestore({ operacao: "writeBatch", dados: patches[], chaveDeDeduplicacao: "limparLista:{salaId}:{timestamp}" })`.
4. Toast: "Lista limpa para o próximo mês (X itens preservados)".
5. Lista viva atualizada → usuário continua.

---

## 4. Invariantes

- ✅ **Preserva:** `name`, `categoryId`, `id`, `versaoAutoridade`, `versaoSemantica`,
  `apelidoChaveFiscal`, `rawName`, `fingerprint`, `categoryLabel`.
- ✅ **Zera:** `qty=1`, `price=0`, `totalPrice=0`, `status="pending"`,
  `financialIntegrity="OK"`, `versaoEdicao++`.
- ✅ Escrita em **lote atômico** (`writeBatch` via ponto único).
- ❌ Não apaga itens — só reseta campos.
- ❌ Não toca no histórico (`historico/{mes}` intocado).

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/paginas/PaginaDeFinalizarMes.tsx` | botão + integração |
| `src/ganchos/itens/useOperacoesDoItem.ts` | nova função `limparListaParaProximoMes(salaId)` |
| `src/ganchos/itens/__tests__/useOperacoesDoItem.test.tsx` | teste de limpeza em lote |
| `src/servicos/foraLinha/escritaNoFirestore.ts` | confirmar que `writeBatch` aceita patches parciais (já deve) |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, `financeiro/invariantes.ts`,
US-24, US-26.

---

## 6. Critérios de aceite (testáveis)

1. Botão "Limpar para o próximo mês" visível após fechar mês.
2. Modal de confirmação com texto correto.
3. Confirmar → lista viva: todos itens com `qty=1`, `price=0`, `status="pending"`,
   `financialIntegrity="OK"`, `versaoEdicao` incrementado.
4. `name` e `categoryId` idênticos ao antes.
5. Toast com contagem correta.
6. Cancelar → zero mudanças.
7. Escrita atômica: simular falha no meio do batch → nenhum item parcialmente atualizado
   (rollback via `writeBatch`).

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(compras): limpar lista para o proximo mes`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Batch grande (muitos itens) → estouro de 500 ops | `escreverNoFirestore` já faz chunk de 500 (constante `LIMITE_DE_OPERACOES_POR_LOTE`) |
| Usuário clica "Limpar" por engano | Modal de confirmação explícito; ação não destrutiva (nomes preservados) |