# Contrato — Sprint E0-4: Nada da nota escreve na lista viva

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_3_US-03_LocalStorageCache.md` e
> `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A lacuna **L1** (descoberta em `01-DESCOBERTA.md`) era: a ingestão da NFC-e escrevia
itens na lista viva (`salas/{sala}/items`), misturando planejado com comprado.
A sprint 1 resolveu na prática — a ingestão real passa por `useComprasPreservadas`
→ `persistencia/comprasPreservadas` → `notasFiscais[]`, e `reconciliarListaComNfce`
(não tem consumidor de produção) não é mais chamado.

Esta sprint **prova com teste de integração** que a lista viva **não muda** ao
importar uma nota fiscal.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-04 | Teste de integração: importar nota NFC-e completa → `salas/{sala}/items` **inalterado** |
| US-04b | Documentar no código (comentário) que a lista viva é intocável pela NFC-e |

**Fora de escopo:** código de produção (já está correto), UI.

---

## 3. Comportamento exigido

**Teste de integração** em `src/servicos/nfce/__tests__/integracaoListaViva.test.ts`:

```ts
it("importar NFC-e não altera a lista viva", async () => {
  // 1. Criar sala com itens na lista viva
  const salaId = "TESTE-LISTA-VIVA";
  const itensIniciais = [
    { id: "item-1", name: "arroz", qty: 1, price: 20, status: "pending" },
    { id: "item-2", name: "feijao", qty: 1, price: 8, status: "pending" },
  ];
  await seedListaViva(salaId, itensIniciais);

  // 2. Processar NFC-e com itens diferentes
  const nfce = criarNfceMock({ itens: [{ name: "ARROZ TIPO 1 5KG", total: 22 }] });
  await processarNfce(salaId, nfce);

  // 3. Afirmar: lista viva IDÊNTICA ao estado inicial
  const listaApos = await lerListaViva(salaId);
  expect(listaApos).toEqual(itensIniciais); // mesma ordem, mesmos IDs, mesmos campos

  // 4. A nota foi para o histórico, não para a lista
  const historico = await lerHistoricoMes(salaId, mesAtual);
  expect(historico.notasFiscais).toHaveLength(1);
  expect(historico.notasFiscais[0].itens).toHaveLength(1);
});
```

---

## 4. Invariantes

- ✅ Teste **não muda código de produção** — só valida o comportamento atual.
- ✅ Lista viva = `salas/{sala}/items` (coleção de documentos).
- ✅ Histórico = `salas/{sala}/historico/{YYYY-MM}` (documento com `notasFiscais[]`).
- ✅ `reconciliarListaComNfce` continua sem consumidor (já documentado em `04-ESTADO-ATUAL.md` §3).

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/nfce/__tests__/integracaoListaViva.test.ts` | **novo** — teste de integração |
| `src/servicos/nfce/reconciliarListaComNfce.ts` | comentário no topo: "⚠️ SEM CONSUMIDOR DE PRODUÇÃO — a ingestão real usa useComprasPreservadas" |

**Não tocar:** código de produção, `firestore.rules`, UI, hooks.

---

## 6. Critérios de aceite (testáveis)

1. Teste roda e passa: lista viva antes = lista viva depois de importar NFC-e.
2. Histórico do mês ganha a nota (`notasFiscais.length === 1`).
3. Itens da nota ficam no histórico, não na lista viva.
4. Teste é determinístico, não depende de tempo, rede ou `localStorage`.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `test(nfce): prova que NFC-e nao escreve na lista viva`. PR para `dev`.

---

## 8. Nota

Esta é a **última sprint do E0**. Com ela verde, E1 e E3 podem começar em paralelo
(E1 usa metadados do histórico; E3 usa CNPJ/UF e histórico).