# Contrato — Sprint E3-4: Janela de 90 dias e robustez (mediana vs outlier)

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_3_US-16_EscopoCascata.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Preços variam no tempo. Uma promoção isolada (Black Friday, queima de estoque) não
deve mover a estimativa. A **mediana** em **janela de 90 dias** é robusta:
- Promoção = outlier → ignorada pela mediana
- Tendência real de preço (inflação, troca de fornecedor) → capturada aos poucos

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-17 | `opcoes.janelaDias` (default 90) — descarta observações com `data < hoje - janelaDias` |
| US-17b | `hoje` injetado como parâmetro (testável) — **nunca** `Date.now()` dentro da função |
| US-17c | Teste de outlier: 9 obs em R$ 10 + 1 obs em R$ 5 (promoção) → mediana R$ 10 |
| US-17d | Teste de tendência: 10 obs subindo R$ 0,10/mês → mediana acompanha |

**Fora de escopo:** cache (US-18).

---

## 3. Comportamento exigido

1. `opcoes.janelaDias` (number, default 90) — corte inferior inclusivo:
   `observacao.data >= dataLimite` onde `dataLimite = hoje - janelaDias`.
2. `hoje` passado em `opcoes.hoje` (string "YYYY-MM-DD"). Em produção, hook/UI injeta
   `formatarDataHoje()`; em teste, injeta data fixa.
3. **Mediana** (não média) — já em US-14. US-17 valida que outlier não move.
4. Constantes em `constantes/analises.ts`:
   ```ts
   export const JANELA_PADRAO_DIAS = 90;
   export const MIN_OBS_PARA_ESTATISTICA = 3;
   ```

---

## 4. Invariantes

- ✅ Função pura — `hoje` injetado, sem `Date.now()`.
- ✅ Janela **inclusiva** no limite (>=).
- ❌ Não remove observações do array original — filtra em cópia.

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/analises/estatisticaDePreco.ts` | integrar `janelaDias` e `hoje` |
| `src/constantes/analises.ts` | `JANELA_PADRAO_DIAS = 90` |
| `src/servicos/analises/__tests__/estatisticaDePreco.test.ts` | testes de janela + outlier + tendência |

**Não tocar:** `firestore.rules`, UI, hooks.

---

## 6. Critérios de aceite (testáveis)

1. 10 obs nos últimos 120 dias, janela 90 → só as 5 mais recentes entram no cálculo.
2. 9 obs R$ 10 + 1 obs R$ 5 (promoção, hoje) → mediana R$ 10 (outlier ignorado).
3. 10 obs subindo R$ 0,10/mês linear → mediana reflete valor central do período.
4. `hoje` injetado → teste determinístico (não flaky por data real).
5. `janelaDias: 0` → só observações de hoje entram (edge case).

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(analises): janela 90 dias e robustez da mediana`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| `hoje` não injetado em produção | Hook `useEstatisticaDePreco` injeta `formatarDataHoje()`; documentar no README do serviço |
| Promoção longa (semana inteira) vira vários outliers | Mediana ignora enquanto minoria; se promoção virar maioria, é nova realidade de preço |