# Contrato — Sprint E4-4: Degradação por quantidade de notas

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_3_US-21_EstimativaPorItem.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A confiança na estimativa depende de quantas observações a sustentam. A UI deve
comunicar isso visualmente, sem alarmismo:

| Notas com observação | Label | Significado |
|---|---|---|
| 0 | (nada) | Sem base — não mostra estimativa |
| 1 | "como da última vez" | Valor único, sem mediana — pode ser promoção ou preço cheio |
| 2+ | "mediana de X compras" | Estatística robusta, faixa visível |

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-22 | `degradacao` no `EstimativaLista` e `EstimativaItem` (já em US-19/US-21) |
| US-22b | UI do `TotalEstimadoLista` mostra badge/ícone conforme `degradacao` |
| US-22c | UI do `EstimativaItem` mostra badge/ícone conforme `degradacao` do item |
| US-22d | Textos: `"como da última vez"` | `"mediana de {N} compras"` |
| US-22e | Testes dos 3 casos (0, 1, 2+) no hook e nos componentes |

**Fora de escopo:** rótulo de honestidade (US-20 — já feito), invariante financeira (US-23).

---

## 3. Comportamento exigido

1. **Hook `useEstimativaLista`** (US-19) já calcula `degradacao` global:
   - `itensComEstimativa === 0` → `"nenhuma"`
   - `itensComEstimativa === 1 && contagemTotal === 1` → `"ultimaVez"`
   - `itensComEstimativa >= 2` → `"mediana"`

2. **Hook `useEstatisticaDePreco`** (E3/US-18) já retorna `contagem` por item.
   `EstimativaItem.degradacao`:
   - `contagem === 0` → `"nenhuma"` (item não renderiza estimativa)
   - `contagem === 1` → `"ultimaVez"`
   - `contagem >= 2` → `"mediana"`

3. **Componente `TotalEstimadoLista`** (US-19) renderiza badge:
   ```tsx
   {degradacao === "ultimaVez" && <Badge variant="outline">como da última vez</Badge>}
   {degradacao === "mediana" && <Badge>mediana de {itensComEstimativa} itens</Badge>}
   ```

4. **Componente `EstimativaItem`** (US-21) renderiza badge inline:
   ```tsx
   {degradacao === "ultimaVez" && <span className={estilos.badge}>como da última vez</span>}
   {degradacao === "mediana" && <span className={estilos.badge}>mediana de {contagem} compras</span>}
   ```

5. Badge `variant="outline"` para "última vez" (menos confiança), `variant="default"`
   para "mediana" (mais confiança). Usa `Badge` de `componentes/ui/badge.tsx`.

---

## 4. Invariantes

- ✅ `degradacao === "nenhuma"` → **nenhum badge** (não mostra estimativa).
- ✅ Textos exatos: `"como da última vez"`, `"mediana de {N} compras"`.
- ✅ Badge usa componente `Badge` do design system (já existe).
- ❌ Não mostra "1 compra" solto — sempre "como da última vez" ou "mediana de...".

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/ganchos/calculados/useEstimativaLista.ts` | garantir `degradacao` global correto |
| `src/componentes/TotalEstimadoLista/TotalEstimadoLista.tsx` | badge global |
| `src/componentes/ui/EstimativaItem.tsx` | badge por item |
| `src/componentes/ui/EstimativaItem.module.css` | estilos do badge inline |
| `src/componentes/TotalEstimadoLista/__tests__/TotalEstimadoLista.test.tsx` | testes de degradação |
| `src/componentes/ui/__tests__/EstimativaItem.test.tsx` | testes de degradação por item |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, serviço de estatística (E3).

---

## 6. Critérios de aceite (testáveis)

1. Lista com 0 itens com estimativa → `TotalEstimadoLista` sem badge, sem total.
2. Lista com 1 item, contagem=1 → badge "como da última vez" (outline).
3. Lista com 3 itens, contagens ≥2 → badge "mediana de 3 itens" (default).
4. `EstimativaItem` com `contagem=1` → badge "como da última vez".
5. `EstimativaItem` com `contagem=5` → badge "mediana de 5 compras".
6. Snapshots visuais dos 3 estados.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(estimativa): degradacao visual por quantidade de notas`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Badge "como da última vez" assusta usuário | Variant `outline` (menos destaque); texto honesto, não alarmista |
| Usuário confunde "mediana" com "preço real" | Rótulo de honestidade (US-20) já diz "mediana de X compras" |