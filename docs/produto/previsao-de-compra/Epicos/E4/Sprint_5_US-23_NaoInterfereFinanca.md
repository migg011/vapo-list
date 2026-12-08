# Contrato — Sprint E4-5: Estimativa não interfere na autoridade financeira

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_4_US-22_Degradacao.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

> **⚠ Desvio registrado (01/12/2026):** `stripFinancialFields` **não existe**. A guarda
> real é `financeiro/guardaSemantica.ts` (`CAMPOS_SEMANTICOS_PERMITIDOS`) e a limpeza de
> sobra de estimativa é `removerCamposDeEstimativa`/`campoDeEstimativaNoPayload`, com
> `CAMPOS_DE_ESTIMATIVA` em `constantes/financeiro.ts`. Nenhum campo financeiro
> (`quantidade`/`preco`/`precoTotal`) é tocado pela estimativa. Detalhes em `AGENTS.md` §11.

---

## 1. Contexto

A **autoridade financeira** é exclusiva do usuário (AGENTS.md §9). A estimativa é
uma **dica**, nunca um valor gravado. O sistema já tem guardas:
- `stripFinancialFields` (em `financeiro/invariantes.ts`) remove campos de estimativa
  de qualquer payload que vá para o Firestore.
- `financialIntegrity` no item garante que `qty`, `price`, `totalPrice` só mudam
  por ação explícita do usuário.

Esta sprint **prova com testes** que a estimativa nunca vaza para o persistido.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-23 | Teste de integração: fluxo completo (lista → estimativa → adicionar item → editar preço → salvar) → `stripFinancialFields` remove campos de estimativa |
| US-23b | Teste unitário: `stripFinancialFields(payloadComEstimativa)` → payload sem `precoEstimado`, `totalEstimado`, `degradacao`, `escopoUsado` |
| US-23c | Teste: `financialIntegrity` do item não muda quando estimativa é exibida |
| US-23c | Documentar no código: campos de estimativa são **derived state**, nunca persistidos |

**Fora de escopo:** lógica de estimativa (US-19 a US-22 já prontas).

---

## 3. Comportamento exigido

### `stripFinancialFields` (já existe em `financeiro/invariantes.ts`)
- Remove: `precoEstimado`, `totalEstimado`, `degradacao`, `escopoUsado`,
  `contagemEstimativa`, `dataMaisRecenteEstimativa`, `rotuloHonestidade`.
- Mantém: `name`, `qty`, `price`, `totalPrice`, `categoryId`, `status`,
  `financialIntegrity`, `versaoAutoridade`, `versaoSemantica`, `versaoEdicao`,
  `apelidoChaveFiscal`, etc.

### Testes em `src/servicos/financeiro/__tests__/invariantes.test.ts`
1. `stripFinancialFields` com payload contendo campos de estimativa → sai limpo.
2. `validarItemFinanceiro` com item que tem `price` vindo de estimativa (simulado)
   → **não** aceita como `price` válido (o `price` do item deve vir de input do usuário).
3. `financialIntegrity` de item que só teve estimativa exibida → permanece
   `"OK"` (ou estado anterior), não degrada.

### Documentação no código
- Em `src/ganchos/calculados/useEstimativaLista.ts`: comentário no topo
  `"ESTIMATIVA É DERIVED STATE — NUNCA PERSISTIDA. stripFinancialFields remove."`
- Em `src/componentes/ui/EstimativaItem.tsx`: mesmo comentário.

---

## 4. Invariantes

- ✅ Estimativa = **derived state** (hook + componente), nunca estado persistido.
- ✅ `stripFinancialFields` é a **rede de segurança** — roda em todo payload de escrita.
- ✅ `financialIntegrity` não degrada por exibição de estimativa.
- ❌ Nenhum campo de estimativa no schema do item (`esquema.ts` não tem).

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/financeiro/__tests__/invariantes.test.ts` | 3 testes de integração/unid. (adicionar ao arquivo existente) |
| `src/ganchos/calculados/useEstimativaLista.ts` | comentário de derived state |
| `src/componentes/ui/EstimativaItem.tsx` | comentário de derived state |
| `src/servicos/financeiro/invariantes.ts` | confirmar que `stripFinancialFields` cobre campos de estimativa |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, UI de estimativa (já pronta).

---

## 6. Critérios de aceite (testáveis)

1. `stripFinancialFields({ name: "arroz", qty: 2, price: 10, precoEstimado: 9.5, totalEstimado: 19, degradacao: "mediana" })`
   → `{ name: "arroz", qty: 2, price: 10 }` (campos de estimativa removidos).
2. Item com `financialIntegrity: "OK"` → exibir estimativa → `financialIntegrity` continua `"OK"`.
3. Payload de escrita passando por `escreverNoFirestore` → `stripFinancialFields` roda
   (já integrado no adaptador) → campos de estimativa não chegam ao Firestore.
4. Teste de integração: usuário vê estimativa → edita preço manualmente → salva →
   `price` salvo = valor editado, não estimativa.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
npm run validar:regras      # se mexer em invariantes que tocam rules (não deve)
```

Verde nos quatro/cinco. Commit: `test(financas): estimativa nao interfere na autoridade financeira`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Campo de estimativa novo esquecido no `stripFinancialFields` | Lista de campos removidos em constante `CAMPOS_ESTIMATIVA_PARA_REMOVER` em `constantes/financeiro.ts`; `stripFinancialFields` itera sobre ela |
| `financialIntegrity` degradando por bug | Teste unitário dedicado + integração no CI |