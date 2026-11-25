# Sprints — Previsão de compra e memória de preços

> Cada sprint termina com os gates do AGENTS.md §12: `npm run test` verde ·
> `npm run lint` limpo · `npx tsc -p tsconfig.app.json --noEmit` sem regressão ·
> `npm run build` verde. Sprint que toca schema persistido roda também
> `npm run validar:regras` (emulator, Java 21).
>
> Nenhum deploy (Vercel/Firebase) sem autorização explícita no ato.

## Sprint 0 — Fundação invisível
**Objetivo:** nada muda na tela; os dados passam a existir onde devem.
**Entrega:** US-01, US-02, US-03, US-04.
**Risco principal:** janela de migração (§14). Os campos novos entram no schema com leitura
dupla e rules aceitando os dois formatos.
**Critério de saída:** nota importada grava CNPJ + metadados no Firestore; a lista viva
permanece intocada; teste de integração prova as duas coisas.

## Sprint 1 — Compra imutável
**Objetivo:** o usuário consegue ver o que comprou, com nome fiscal, sem poder mexer.
**Entrega:** US-05, US-06, US-07, US-08.
**Risco principal:** expectativa de edição. A tela precisa ser obviamente somente-leitura
(sem botões desabilitados "fantasmas").
**Critério de saída:** mês com 2 notas mostra 2 compras independentes e o total somado.

## Sprint 2 — Conferência que aprende
**Objetivo:** acabar com a duplicata `biscoito` × `BISC CHOC 180G` sem pedir trabalho.
**Entrega:** US-10, US-11, US-12, US-13, US-09.
**Risco principal:** falso positivo. Política conservadora + testes de "não casar".
**Critério de saída:** depois de uma confirmação, a compra seguinte da mesma casa casa
sozinha; "sabão" × "sabonete" continua caindo em `conferir`.

## Sprint 3 — Base de preços
**Objetivo:** o sistema sabe quanto cada produto costuma custar, por loja.
**Entrega:** US-14, US-15, US-16, US-17, US-18.
**Risco principal:** custo de leitura do histórico e ambiguidade de unidade.
**Critério de saída:** consulta de preço por produto devolve mediana com escopo declarado
em < 50 ms com cache quente, e prova de outlier (promoção não move a mediana).

## Sprint 4 — Estimativa na lista
**Objetivo:** a promessa visível — "sair de casa sabendo quanto vai gastar".
**Entrega:** US-19, US-20, US-21, US-22, US-23.
**Risco principal:** parecer valor real. O rótulo é parte do critério de aceite, não enfeite.
**Critério de saída:** lista com histórico mostra total estimado com escopo, amostra e data;
lista sem histórico não mostra nada e nada quebra.

## Sprint 5 — Ciclo
**Objetivo:** fechar o laço ("utiliza a mesma lista ou cria uma nova").
**Entrega:** US-24, US-25, US-26.
**Critério de saída:** repetir lista não carrega preços antigos nem status; fechamento do
mês continua verde.

---

## Sequenciamento e por quê

```
Sprint 0  fundação (sem valor visível, sem risco de produto)
   ↓
Sprint 1  compra imutável  ← conserta a poluição da lista (dor real, hoje)
   ↓
Sprint 2  conferência aprendida  ← conserta a duplicata (dor real, hoje)
   ↓
Sprint 3  base de preços  ← infraestrutura invisível de novo
   ↓
Sprint 4  estimativa  ← a promessa
   ↓
Sprint 5  ciclo  ← conveniência
```

Ordem deliberada: **consertar antes de prever.** Estimar sobre um histórico contaminado
por duplicatas produz número errado com cara de verdade — o pior resultado possível para
a confiança no produto.

## Pontos de decisão antes do Sprint 4 (não bloqueiam 0–3)

1. Estimativa por item entra no mesmo sprint ou vira sprint próprio? (depende do custo real
   de US-21 medido no Sprint 3)
2. O total estimado fica no cabeçalho do resumo ou no rodapé fixo da lista?
3. A aba de metadados mostra cidade/UF? Só se o HTML trouxer; nunca inventar.
4. Como o usuário indica o mercado antes de sair de casa? (a) última loja por padrão,
   (b) seletor opcional, (c) média geral com "ajustar por mercado". Isso define US-16/US-19.
