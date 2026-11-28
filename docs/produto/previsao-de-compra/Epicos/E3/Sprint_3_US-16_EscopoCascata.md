# Contrato — Sprint E3-3: Escopo em cascata (mesma loja → todas → categoria)

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_2_US-15_NormalizacaoUnidade.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A estimativa de preço deve ser o mais precisa possível. A cascata:
1. **Mesma loja (CNPJ)** — observações só daquela loja (mais relevante)
2. **Todas as lojas** — fallback se mesma loja tem poucas observações
3. **Categoria** — fallback final se produto nunca comprado naquela loja

Cada resposta **declara o escopo usado** para transparência.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-16 | `calcularEstatisticaDePreco` aceita `opcoes.escopo: "mesmaLoja" | "todasLojas" | "categoria"` e `fallback: true` |
| US-16b | Se escopo pedido retorna `contagem < 3` (configurável) → tenta próximo escopo na cascata |
| US-16c | Resposta **sempre** inclui `escopoUsado` real (pode ser diferente do pedido) |
| US-16c | Teste cobre os 3 níveis e o fallback |

**Fora de escopo:** janela 90d (US-17), cache (US-18).

---

## 3. Comportamento exigido

1. `opcoes.escopo` define o **primeiro** escopo tentado.
2. `opcoes.fallback` (default `true`) habilita a cascata.
3. Limiar mínimo de observações: `MIN_OBS = 3` (constante em `constantes/analises.ts`).
   - Se `contagem >= MIN_OBS` → retorna com `escopoUsado = escopo pedido`.
   - Se `contagem < MIN_OBS` e `fallback === true` → tenta próximo:
     - `mesmaLoja` → `todasLojas` → `categoria`
     - `todasLojas` → `categoria`
     - `categoria` → para (retorna o que tem, mesmo `< MIN_OBS`).
4. `escopoUsado` na resposta reflete **onde realmente buscou**.
5. `cnpjAlvo` obrigatório se `escopo === "mesmaLoja"`.
   `categoriaAlvo` obrigatório se `escopo === "categoria"`.

---

## 4. Invariantes

- ✅ Cascata **determinística** — mesma entrada → mesmo escopo usado.
- ✅ `escopoUsado` **nunca** mente — se pediu "mesmaLoja" mas caiu em "categoria",
  a resposta diz "categoria".
- ❌ Não inventa observações — se não há dados em nenhum escopo, retorna `null`.

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/analises/estatisticaDePreco.ts` | integrar cascata + `MIN_OBS` |
| `src/constantes/analises.ts` | **novo** — `MIN_OBS_PARA_ESTATISTICA = 3` |
| `src/servicos/analises/__tests__/estatisticaDePreco.test.ts` | testes de cascata (3 níveis + fallback) |

**Não tocar:** `firestore.rules`, UI, hooks.

---

## 6. Critérios de aceite (testáveis)

1. Pedido `mesmaLoja` com 5 obs → retorna `escopoUsado: "mesmaLoja"`.
2. Pedido `mesmaLoja` com 1 obs + `fallback: true` → tenta `todasLojas`; se lá tem 4 obs → retorna `escopoUsado: "todasLojas"`.
3. Pedido `todasLojas` com 2 obs → tenta `categoria`; se lá tem 6 obs → `escopoUsado: "categoria"`.
4. Pedido `categoria` com 1 obs → retorna `escopoUsado: "categoria"` (último da cascata).
5. `fallback: false` → respeita escopo pedido mesmo com `< MIN_OBS`.
6. Sem dados em nenhum escopo → `null`.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(analises): escopo em cascata mesma-loja-todas-categoria`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| `MIN_OBS = 3` arbitrário | Constante em `constantes/analises.ts`; ajustável sem mexer no código |
| Loop infinito na cascata | Cascata linear (3 passos fixos), não recursiva |