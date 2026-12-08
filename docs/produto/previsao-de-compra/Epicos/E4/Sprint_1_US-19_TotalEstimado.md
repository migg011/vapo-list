# Contrato — Sprint E4-1: Total estimado da lista

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

> **⚠ Desvio registrado (03/12/2026):** o componente `TotalEstimadoLista` previsto aqui
> **não existe**. O preço estimado aparece no próprio item pendente (total com `≈` e campo
> unitário em tom estimado) e o **Projetado** do painel/resumo soma real + estimativa
> (`calcularProjetadoComEstimativa`, só exibição). O snapshot do mês continua real-only.
> Detalhes em `AGENTS.md` §11.

---

## 1. Contexto

O usuário abre a lista e vê, no topo/resumo: **"≈ R$ 420 · 5 compras nesta loja · última em out/2026"**.
Esse valor é a soma das medianas de preço (E3) × quantidades planejadas, para itens que
têm histórico. Itens sem histórico não entram no total.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-19 | Hook `useEstimativaLista(listaViva, apelidos)` → `EstimativaLista` |
| US-19b | Componente `TotalEstimadoLista` no topo da `AplicacaoDeCompras` / `PaginaDeFinalizarMes` |
| US-19c | Soma: `Σ(qtyPlanejada * precoMediano)` só dos itens com `precoMediano` válido |
| US-19d | Mostra: total estimado + `itensComEstimativa` + `itensSemEstimativa` + `degradacao` |

**Fora de escopo:** rótulo de honestidade (US-20 — componente separado), por item (US-21),
degradação visual detalhada (US-22), invariante financeira (US-23).

---

## 3. Comportamento exigido

1. **Hook** `useEstimativaLista` em `src/ganchos/calculados/useEstimativaLista.ts`:
   - Recebe `listaViva: Item[]` e `apelidos: MapaDeApelidos`.
   - Para cada item da lista:
     - `produtoChave = apelidos[item.name]?.chaveFiscal ?? chaveDoApelido(item.name)`
     - Chama `useEstatisticaDePreco(produtoChave, { escopo: "mesmaLoja", fallback: true })` (E3/US-18).
     - Se retorna `EstatisticaDePreco` → `precoMediano = estatistica.mediana`.
     - `valorEstimadoItem = qtyPlanejada * precoMediano`.
   - Soma `totalEstimado = Σ valorEstimadoItem`.
   - Conta `itensComEstimativa` e `itensSemEstimativa`.
   - `degradacao`:
     - `0` itens com estimativa → `"nenhuma"`
     - `1` item com estimativa e `contagem === 1` → `"ultimaVez"`
     - `≥2` itens com estimativa → `"mediana"`

2. **Componente** `TotalEstimadoLista` em `src/componentes/TotalEstimadoLista/`:
   - Props: `estimativa: EstimativaLista`.
   - Renderiza: `≈ R$ {totalEstimado.toFixed(2)} · {itensComEstimativa} itens com base · {itensSemEstimativa} sem base`.
   - **Obrigatório:** inclui `<RotuloHonestidade />` (US-20, componente separado).

3. Integração:
   - `AplicacaoDeCompras` (lista viva) → topo da lista.
   - `PaginaDeFinalizarMes` (antes de fechar) → resumo.

---

## 4. Invariantes

- ✅ Itens sem estimativa **não** entram no total (não assumem preço 0).
- ✅ `qtyPlanejada` vem da lista viva (`item.qty` com status `pending`).
- ✅ Apelidos aprendidos (sprint 1/2) melhoram a `produtoChave`.
- ❌ Nenhum campo financeiro do item alterado (`price`, `totalPrice` intocados).
- ❌ Estimativa **não** gravada no Firestore — só estado local/derived.

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/ganchos/calculados/useEstimativaLista.ts` | **novo** — hook principal |
| `src/ganchos/calculados/__tests__/useEstimativaLista.test.tsx` | **novo** |
| `src/componentes/TotalEstimadoLista/TotalEstimadoLista.tsx` | **novo** |
| `src/componentes/TotalEstimadoLista/TotalEstimadoLista.module.css` | **novo** |
| `src/componentes/TotalEstimadoLista/__tests__/TotalEstimadoLista.test.tsx` | **novo** |
| `src/componentes/AplicacaoDeCompras/AplicacaoDeCompras.tsx` | integrar `TotalEstimadoLista` no topo |
| `src/paginas/PaginaDeFinalizarMes.tsx` | integrar no resumo |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, `financeiro/invariantes.ts`
(US-23 testa depois), `RotuloHonestidade` (US-20 — componente separado).

---

## 6. Critérios de aceite (testáveis)

1. Lista com 3 itens: 2 com histórico (mediana R$ 10 e R$ 20, qty 2 e 1) + 1 sem histórico
   → total = 2*10 + 1*20 = R$ 40, `itensComEstimativa=2`, `itensSemEstimativa=1`.
2. Item com apelido aprendido usa `produtoChave` do apelido (busca mais precisa).
3. `degradacao`: 0 → "nenhuma", 1 item com contagem=1 → "ultimaVez", ≥2 → "mediana".
4. Hook recomputa quando `listaViva` ou `apelidos` mudam.
4. Componente renderiza total formatado (`formatarMoeda`) + contadores.
5. **Zero** escrita no Firestore.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(estimativa): total estimado da lista`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Muitos itens → muitas chamadas a `useEstatisticaDePreco` | Hook faz batch: agrupa `produtoChave` únicos, chama uma vez por chave única |
| `useEstatisticaDePreco` assíncrono → hook retorna `undefined` inicial | `useEstimativaLista` retorna `{ totalEstimado: 0, carregando: true, ... }` até resolver |
| Apelido aponta para produto errado | Apelido vem de confirmação humana (sprint 1/2); se errado, usuário esquece (US-27) |