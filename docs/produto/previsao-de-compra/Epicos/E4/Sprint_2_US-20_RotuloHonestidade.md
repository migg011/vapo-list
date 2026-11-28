# Contrato — Sprint E4-2: Rótulo de honestidade obrigatório

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_1_US-19_TotalEstimado.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Toda estimativa mostrada ao usuário **deve** vir acompanhada de um rótulo que diga:
- Quantas observações sustentam o número
- Qual escopo foi usado (mesma loja / todas lojas / categoria)
- Quando foi a observação mais recente

Isso evita que o usuário confie cegamente numa mediana baseada em 1 nota de 6 meses atrás.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-20 | Componente `RotuloHonestidade` (em `componentes/ui/`) |
| US-20b | Props: `{ contagem: number; escopoUsado: "mesmaLoja"|"todasLojas"|"categoria"; dataMaisRecente: string }` |
| US-20b | Textos padronizados (ver abaixo) |
| US-20c | **Regra:** nenhuma tela mostra estimativa sem `<RotuloHonestidade />` |
| US-20d | Teste de integração: `TotalEstimadoLista` e estimativa por item (US-21) incluem o rótulo |

**Fora de escopo:** lógica de estimativa (US-19, US-21), degradação visual (US-22).

---

## 3. Textos padronizados

| `contagem` | `escopoUsado` | Texto |
|---|---|---|
| 0 | — | *"Sem base de preços para este item"* |
| 1 | qualquer | *"Baseado em 1 compra {escopo} em {data}"* |
| 2+ | qualquer | *"Mediana de {contagem} compras {escopo} (última em {data})"* |

`{escopo}` renderizado como:
- `mesmaLoja` → "nesta loja"
- `todasLojas` → "em lojas visitadas"
- `categoria` → "na categoria"

`{data}` → `formatarDataBrasileira(dataMaisRecente)` (DD/MM/AAAA).

---

## 4. Comportamento exigido

1. Componente `RotuloHonestidade` em `src/componentes/ui/RotuloHonestidade.tsx`:
   - Props tipadas (interface acima).
   - Renderiza `<span className={estilos.rotulo}>` com o texto.
   - Acessibilidade: `aria-label` com texto completo.
   - Estilo: texto pequeno, cor neutra (cinza), não compete com o valor.
2. **Uso obrigatório:** `TotalEstimadoLista` (US-19) e estimativa por item (US-21)
   **devem** incluir `<RotuloHonestidade />` como filho/irmão do valor.
3. Teste de contrato: `RotuloHonestidade` com todas as combinações de props
   → snapshot de texto exato.

---

## 5. Invariantes

- ✅ Componente **puro** — props → texto, sem efeitos, sem estado.
- ✅ Textos **exatos** conforme tabela — sem variação criativa.
- ❌ Nenhuma estimativa renderizada sem o rótulo (lint rule? code review?).
- ❌ Não usa `dataMaisRecente` se `contagem === 0`.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/componentes/ui/RotuloHonestidade.tsx` | **novo** |
| `src/componentes/ui/RotuloHonestidade.module.css` | **novo** |
| `src/componentes/ui/__tests__/RotuloHonestidade.test.tsx` | **novo** |
| `src/componentes/ui/index.ts` | barrel export |
| `src/componentes/TotalEstimadoLista/TotalEstimadoLista.tsx` | incluir `<RotuloHonestidade />` |
| `src/componentes/TotalEstimadoLista/__tests__/TotalEstimadoLista.test.tsx` | teste de presença do rótulo |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, hook de estimativa (US-19).

---

## 7. Critérios de aceite (testáveis)

1. `contagem=0` → "Sem base de preços para este item".
2. `contagem=1, escopo=mesmaLoja, data=15/10/2026` → "Baseado em 1 compra nesta loja em 15/10/2026".
3. `contagem=5, escopo=todasLojas, data=01/11/2026` → "Mediana de 5 compras em lojas visitadas (última em 01/11/2026)".
4. `contagem=3, escopo=categoria, data=20/09/2026` → "Mediana de 3 compras na categoria (última em 20/09/2026)".
5. `TotalEstimadoLista` renderiza `<RotuloHonestidade />` com props corretas.
6. Snapshot de texto exato para cada combinação.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(ui): rotulo de honestidade obrigatorio para estimativas`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Texto longo em telas pequenas | CSS `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` + tooltip com texto completo |
| Tradução futura (i18n) | Textos em constante separada `constantes/rotulosHonestidade.ts` para extração fácil |