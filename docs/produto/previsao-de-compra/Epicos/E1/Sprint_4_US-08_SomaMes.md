# Contrato — Sprint E1-4: Várias notas no mesmo mês, somadas no mês

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_3_US-07_Navegacao.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Um mês pode ter várias notas fiscais (idivas ao mercado, farmácia, padaria).
O total do mês (`RegistroDoHistorico.totalSpent`) deve ser a **soma dos `totalValue`
de cada nota**. Cada nota permanece independente — não há fusão de itens entre notas.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-08 | `RegistroDoHistorico.totalSpent` = `soma(notasFiscais[i].totalValue)` |
| US-08b | `RegistroDoHistorico.totalProjected` = `soma(notasFiscais[i].totalValue)` (mesma base) |
| US-08c | Teste: 3 notas no mesmo mês → total do mês = soma das 3 |
| US-08d | UI do histórico mostra o total do mês (já existe) conferindo com a soma |

**Fora de escopo:** trazer itens (US-09), estimativa (E4).

---

## 3. Comportamento exigido

1. **Gravação:** ao registrar uma nota (US-02), o `historicoDaNota.ts` recalcula
   `totalSpent` e `totalProjected` do mês como soma de `notasFiscais[i].totalValue`.
2. **Leitura:** `TelaDeHistorico` e `ModalDeDetalheDoMes` mostram o total do mês
   vindo do registro (já existe) — apenas validar que confere.
3. **Teste de integração** em `historicoDaNota.test.ts`:
   - Criar mês vazio
   - Registrar nota 1 (R$ 150,00)
   - Registrar nota 2 (R$ 80,00)
   - Registrar nota 3 (R$ 220,00)
   - Afirmar: `registro.totalSpent === 450` e `registro.totalProjected === 450`
   - Afirmar: `registro.notasFiscais.length === 3`

---

## 4. Invariantes

- ✅ Cada nota é independente — itens **não** se misturam entre notas.
- ✅ `totalSpent` e `totalProjected` **sempre** derivados da soma das notas.
- ❌ Nenhum campo financeiro dos itens alterado.
- ❌ Nenhuma escrita fora de `escreverNoFirestore` (já usa em US-02).

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/nfce/historicoDaNota.ts` | recalcular `totalSpent`/`totalProjected` como soma das notas |
| `src/servicos/nfce/__tests__/historicoDaNota.test.ts` | teste de integração com 3 notas |
| `src/servicos/persistencia/__tests__/regrasDaJanela.test.ts` | validar que rules aceitam `totalSpent`/`totalProjected` derivados |

**Não tocar:** UI (já mostra o total), `firestore.rules` schema (já existe), hooks.

---

## 6. Critérios de aceite (testáveis)

1. 3 notas no mesmo mês → `totalSpent` = soma dos 3 `totalValue`.
2. `totalProjected` = `totalSpent` (mesma base).
3. Apagar uma nota (se houver ação) → total recalculado (fora de escopo, mas não quebra).
4. `notasFiscais.length` confere com número de notas registradas.
5. Teste roda offline (mock do Firestore) e passa.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
npm run validar:regras      # se mexer em rules
```

Verde nos quatro/cinco. Commit: `feat(historico): total do mes e soma das notas`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Race condition: duas notas registradas ao mesmo tempo | `escreverNoFirestore` com `chaveDeDeduplicacao` por nota; recálculo atômico no `updateDoc` |
| Nota com `totalValue` inválido | Validação em US-02 garante `totalValue` number ≥ 0 |