# Épico E4 — Estimativa na lista

> **Objetivo:** Mostrar ao usuário, **antes de sair de casa**, uma estimativa honesta
> do quanto a lista vai custar. Baseada na memória de preços (E3), com rótulo de
> honestidade obrigatório, sem interferir na autoridade financeira.
>
> **Dependência:** **E3 concluído** (serviço puro de estatística, normalização,
> escopo cascata, janela 90d, cache).
>
> **Princípio anti-dependência:** o app **não pode depender de disciplina do
> usuário**. A estimativa nasce **automaticamente** das notas fiscais já lidas.
> Gamificação explicitamente rejeitada.

---

## Histórias

| Sprint | História | Título | Status |
|---|---|---|---|
| 1 | US-19 | **Total estimado** da lista (linha no topo/resumo) | ✅ Entregue |
| 2 | US-20 | Rótulo de honestidade obrigatório (componente único) | ✅ Entregue |
| 3 | US-21 | Estimativa **por item** (opcional, não invasiva) | ✅ Entregue |
| 4 | US-22 | Degradação por quantidade de notas (0→nada, 1→"como da última vez", 2+→mediana) | ✅ Entregue |
| 5 | US-23 | Estimativa não interfere na autoridade financeira | ✅ Entregue |

> **Status:** ✅ **Épico entregue em 01/12/2026** (PR #19), com as extensões de 03–04/12
> (#29–#36). **Desvios:** US-19 não tem o card `TotalEstimadoLista` — o preço estimado
> aparece no próprio item e no Projetado (`calcularProjetadoComEstimativa`, só exibição);
> no item com `totalPrice` real a estimativa nem aparece; US-23 cita `stripFinancialFields`,
> que **não existe** — a guarda real é `financeiro/guardaSemantica.ts` +
> `removerCamposDeEstimativa`. Detalhes em `AGENTS.md` §11.

---

## Dependências entre histórias

```
US-19 ──▶ US-20 (rótulo no total)
  │
  ├────▶ US-21 (por item, opcional)
  │
  ├────▶ US-22 (degradação visual)
  │
  └────▶ US-23 (invariante transversal)
```

- **US-19** é o valor principal: soma das medianas por item (escopo cascata).
- **US-20** garante que **nenhuma** tela mostra estimativa sem o rótulo.
- **US-21** é opt-in: dica ao lado do campo de qty/preço, nunca preenche à força.
- **US-22** comunica confiança: 0 notas = nada; 1 nota = "como da última vez";
  2+ = mediana + faixa.
- **US-23** é invariante: `stripFinancialFields`/`invariantes` intocados; estimativa
  **nunca** gravada no item.

---

## Extensão de 03/12/2026 — preço estimado no item

O card separado `TotalEstimadoLista` foi **removido**. O preço estimado aparece
agora no próprio produto: a linha do item pendente sem preço mostra o total com
`≈` e, ao expandir, o campo unitário já vem preenchido com a mediana em tom de
estimativa. O preço digitado pelo usuário sempre vence; o valor estimado nunca é
gravado. Um item que já tem `totalPrice` real (vindo de compra) **não** recebe
`≈` nem preenche o campo unitário — só a estimativa de um item sem preço e sem
total aparece.

Para confirmar a estimativa sem digitar, o campo expandido oferece o botão
**Usar estimativa** (visível só no item pendente sem preço, com o rótulo de
honestidade no `title`); ele grava a mediana como preço real do item pelo ponto
único de escrita. É a única ação que transforma estimativa em valor — o resto é
exibição.

O número **Projetado** do painel da lista e do "Resumo do Mês Atual" soma os
preços reais já digitados **mais** a estimativa dos itens pendentes sem preço
(`calcularProjetadoComEstimativa`). Quando há parcela estimada, o valor aparece
com `≈` e uma legenda "inclui ≈ R$ X estimado". É estado derivado só de tela: o
snapshot do mês continua lendo `estatisticas.projected` (apenas preços reais).
Decisão de 03/12/2026: a fonte da sugestão continua a **mediana de 90 dias** do
E3 (não troca por última nota isolada).

---

## Modelo de dados (entrada do E3)

```ts
interface EstimativaItem {
  itemId: string;              // id do item na lista viva
  produtoChave: string;        // chave do apelido, fingerprint exato ou chave tolerante
  nomeProduto: string;
  categoriaId: string;
  qtyPlanejada: number;
  // Saída do serviço de estatística (E3):
  precoMediano?: number;       // reais/unidade
  faixa?: { min: number; max: number };
  contagem?: number;
  escopoUsado?: string;
  dataMaisRecente?: string;
}
```

## Modelo de dados (saída para UI)

```ts
interface EstimativaLista {
  totalEstimado: number;           // soma(qty * precoMediano) dos itens com estimativa
  itensComEstimativa: number;      // quantos itens da lista têm estimativa
  itensSemEstimativa: number;      // quantos não têm
  degradacao: "nenhuma" | "ultimaVez" | "mediana"; // para US-22
  itens: EstimativaItem[];
}
```

---

## Gates de saída do épico

Todas as 5 sprints verdes:

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

(Estimativa é leitura + UI — sem `firestore.rules` a não ser que US-23 exija validação
extra de `stripFinancialFields`).

---

## Notas de implementação

- **Hook principal:** `useEstimativaLista(listaViva, apelidos)` — orquestra
  `useEstatisticaDePreco` (E3/US-18) para cada item da lista.
- **Apelidos:** se item da lista tem apelido aprendido (sprint 1/2), usa o
  `produtoChave` do apelido para buscar preço (mais preciso que nome bruto).
- **Cobertura de todos os produtos (04/12/2026):** a busca de preço é uma cascata
  — apelido aprendido → fingerprint exato → chave tolerante (`tipo:` do produto e
  `produto:` sem marca/variante/volume, em `analises/chaveToleranteDePreco.ts`).
  A chave exata sempre vence; a tolerante é só o degrau de fallback, para o item
  planejado escrito com outro nome ("Arroz" × "ARROZ TIPO 1 5KG"). O grupo
  tolerante **não** normaliza por unidade: comparar uma unidade planejada com um
  preço por quilo inventaria valor. As observações passaram a ler
  `notasFiscais[].itens` (a fonte completa do E3), com o caminho antigo por
  prefixo de id só para notas sem `itens` — sem contar a mesma linha duas vezes.
- **Rótulo único:** componente `RotuloHonestidade` em `componentes/ui/` —
  recebe `{ contagem, escopoUsado, dataMaisRecente }` e renderiza texto padronizado.
- **Não invasivo:** estimativa por item (US-21) aparece como `placeholder` ou
  texto cinza ao lado do input de preço — **nunca** `value` do input.
- **Autoridade financeira:** `stripFinancialFields` (em `financeiro/invariantes.ts`)
  já remove campos de estimativa se alguém tentar gravar. US-23 testa isso.