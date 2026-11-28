# Contrato — Sprint E3-2: Normalização por unidade

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_1_US-14_EstatisticaPreco.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Produtos iguais podem vir em volumes diferentes: "ARROZ 5KG" vs "ARROZ 1KG".
O preço unitário (por kg) só é comparável **quando ambos os lados têm volume
conhecido e na mesma unidade**. Se um tem volume e o outro não, **não** normaliza.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-15 | `normalizarPrecoPorUnidade(observacoes)` — converte `valorUnitario` para preço por unidade base (kg ou L) **só quando ambos têm volume** |
| US-15b | Unidades suportadas: `g`↔`kg`, `ml`↔`l`, `un` (não normaliza) |
| US-15c | Se volume faltar em qualquer observação do grupo → **não normaliza** (mantém preço unitário bruto) |
| US-15d | Saída adiciona `unidadeNormalizada: "kg" | "l" | null` na `EstatisticaDePreco` |

**Fora de escopo:** escopo cascata (US-16), janela 90d (US-17), cache (US-18).

---

## 3. Comportamento exigido

1. Função em `src/servicos/analises/normalizarPorUnidade.ts`:
   ```ts
   export function normalizarPorUnidade(
     observacoes: readonly ObservacaoDePreco[]
   ): ObservacaoDePreco[] // nova array com valorUnitario normalizado e unidadeNormalizada
   ```
2. **Regra de ouro:** normaliza **só se TODAS** as observações do grupo tiverem
   `volume` definido e em unidade compatível (massa OU volume).
   - Ex.: todas têm `g`/`kg` → normaliza para `kg` (divide `valorUnitario` por `volume.valor/1000` se em g).
   - Ex.: uma tem volume, outra não → **não normaliza** (retorna original, `unidadeNormalizada: null`).
3. Conversões:
   - `g` → `kg`: `precoPorKg = valorUnitario / (volume.valor / 1000)`
   - `kg` → `kg`: `precoPorKg = valorUnitario / volume.valor`
   - `ml` → `l`: `precoPorL = valorUnitario / (volume.valor / 1000)`
   - `l` → `l`: `precoPorL = valorUnitario / volume.valor`
   - `un` → **não normaliza** (preço por unidade já é unitário).
4. `unidadeNormalizada` no retorno: `"kg"`, `"l"`, ou `null` (se não normalizou).
5. Integração: `calcularEstatisticaDePreco` (US-14) chama `normalizarPorUnidade`
   **antes** de calcular a mediana, se `opcoes.normalizarUnidade === true`.

---

## 5. Invariantes

- ✅ Função pura, sem I/O.
- ❌ **Nunca** normaliza se volume faltar em qualquer observação.
- ❌ Não mistura massa (`g`/`kg`) com volume (`ml`/`l`) — grupos separados.
- ✅ `un` (unidade) nunca normaliza.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/analises/normalizarPorUnidade.ts` | **novo** |
| `src/servicos/analises/__tests__/normalizarPorUnidade.test.ts` | **novo** |
| `src/servicos/analises/estatisticaDePreco.ts` | integrar `opcoes.normalizarUnidade` |
| `src/servicos/analises/__tests__/estatisticaDePreco.test.ts` | testes com normalização |

**Não tocar:** `firestore.rules`, UI, hooks, componentes.

---

## 7. Critérios de aceite (testáveis)

1. 3 obs: arroz 5kg R$ 20, arroz 1kg R$ 4,50, arroz 10kg R$ 38 → normaliza para kg:
   - 20/5=4, 4.50/1=4.5, 38/10=3.8 → mediana 4.0, `unidadeNormalizada: "kg"`.
2. 2 obs: uma com volume (1kg R$ 5), uma sem volume (R$ 5) → **não normaliza**,
   `unidadeNormalizada: null`, mediana 5.
3. `un` (ex.: "SABONETE 1UN R$ 3") → não normaliza, `null`.
4. Massa (`g`/`kg`) e volume (`ml`/`l`) não se misturam — grupos separados por fingerprint.
5. Integração: `calcularEstatisticaDePreco(obs, { normalizarUnidade: true })` devolve
   estatística com preços normalizados.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(analises): normalizacao por unidade de medida`. PR para `dev`.

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Parser não extrai volume confiável | `normalizarNomeDaNfce` já extrai; fingerprint tem `volume`. Se faltar, regra "não normaliza" protege |
| Unidades exóticas (pc, cx, pct) | Mapear no parser para `un`; `un` não normaliza |