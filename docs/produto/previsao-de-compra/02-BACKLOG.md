# Backlog — Previsão de compra e memória de preços

> Convenção: **Épico → História (US-nn)**. Esforço em P (pequeno, ≤1 dia), M (2–3 dias),
> G (4–5 dias). Toda história carrega critério de aceite observável.
> Regra do §11 do AGENTS.md: pendência nova descoberta no caminho vira entrada lá, não
> conserto de passagem.
>
> **Contratos detalhados por sprint:** ver `Epicos/INDICE.md` e cada `Epicos/E{N}/Sprint_X_US-YY.md`.
> Este arquivo mantém a visão tabular resumida; os contratos são a fonte de verdade para implementação.

## Épico E0 — Fundação invisível

Prepara os dados sem mudar nada na tela. Sem isso, tudo o resto é frágil.

> **Status:** ✅ Entregue entre 28/11 e 01/12/2026 (PRs #8–#17). US-03 foi decidida
> como **já atendida** (o anti-duplicata real lê o Firestore) e US-04 virou teste de
> integração. Detalhes em `AGENTS.md` §11.

| ID | História | Critérios de aceite | Esf. | Depende |
|---|---|---|---|---|
| US-01 ✅ | Derivar **CNPJ** e **UF** da chave de acesso de 44 dígitos | `cnpjPelaChaveDeAcesso` e `ufPelaChaveDeAcesso` puras, com teste de chave real; chave inválida → `ErroDeValidacao` | P | — |
| US-02 ✅ | Levar metadados da nota (**CNPJ, loja, data, total, itens**) para dentro do registro do mês | `notasFiscais[]` do histórico passa a carregar esses campos; leitura tolera notas antigas sem eles (janela §14) | M | US-01 |
| US-03 ✅ | localStorage vira **cache** do anti-duplicata, não fonte de metadados | Reabrir o app em outro dispositivo mostra os metadados da nota; nenhum teste depende só do localStorage | M | US-02 |
| US-04 ✅ | Garantir que **nada** da nota escreve na lista viva | Teste de integração: importar nota não altera `salas/{sala}/items` | M | US-02 |

## Épico E1 — Compra imutável e metadados da nota

> **Status:** ✅ Entregue em 02/12/2026 (PRs #21–#27). A compra é somente-leitura,
> navegável nota a nota, e "Trazer itens" é ação explícita.

| ID | História | Critérios de aceite | Esf. | Depende |
|---|---|---|---|---|
| US-05 ✅ | **Compra** (visão somente-leitura) criada no histórico do mês | Lista com nomes transcritos, quantidade e valor; sem botão de editar/adicionar/remover | M | E0 |
| US-06 ✅ | Aba **Metadados da nota** | Mostra loja, CNPJ, local (UF/cidade quando houver), data, total, nº de itens, chave | P | US-05 |
| US-07 ✅ | Navegação mês → nota → compra | Tocar uma nota abre a Compra e a Conferência daquela nota | P | US-05 |
| US-08 ✅ | Várias notas no mesmo mês, somadas no mês | Total do mês = soma das notas; cada nota permanece independente | P | US-05 |
| US-09 ✅ | "Trazer itens para a lista" como ação **explícita** | Botão na Compra leva itens escolhidos para a lista viva; padrão é não trazer nada | M | US-05 |

## Épico E2 — Conferência aprendida

| ID | História | Critérios de aceite | Esf. | Depende |
|---|---|---|---|---|
| US-10 ✅ | Apelido **produto da lista ↔ produto fiscal** persistido por sala | Confirmar uma correspondência grava o apelido; a próxima compra já casa sem perguntar | M | E0 |
| US-11 ✅ | Casamento automático por apelido antes do fuzzy | O comparador consulta o apelido **antes** da heurística; teste prova que "biscoito" casa com "BISC CHOC 180G" depois de aprendido. *(A ingestão real passa por `useComprasPreservadas`, não por `reconciliarListaComNfce` — esse módulo não tem consumidor de produção, ver `04-ESTADO-ATUAL.md` §3.)* | M | US-10 |
| US-12 ✅ | Nunca casar por engano | Teste de falso positivo: "sabão" × "sabonete" **não** casa sozinho; cai em `conferir` | P | US-11 |
| US-13 ✅ | Estados de conferência explícitos na tela | `encontrado` / `confirmado` / `conferir` / `sem correspondência`, com contagem e valor em cada | P | US-10 |
| US-27 ✅ | **Desaprender** um apelido | A linha aprendida oferece "esquecer"; o documento é removido da sala; a próxima nota volta a perguntar; a confirmação da nota aberta não é afetada | M | US-10 |
| US-28 ✅ | Ver o que a casa aprendeu | Lista recolhível com os pares `rótulo fiscal → nome planejado` da sala, com "esquecer" por linha | P | US-27 |
| US-29 ✅ | Apelidos em tempo real | Aprender ou esquecer em um aparelho reflete no outro sem remontar a sala | P | US-27 |

## Épico E3 — Base de preços (memória)

> **Status:** ✅ Entregue em 01/12/2026 (PR #18): mediana de 90 dias, cascata de
> escopo, normalização de unidade e cache local.

| ID | História | Critérios de aceite | Esf. | Depende |
|---|---|---|---|---|
| US-14 ✅ | Serviço puro de estatística de preço por produto | Entrada: observações (valor, data, loja, volume). Saída: mediana, faixa, contagem, data da mais recente, escopo usado | M | US-02 |
| US-15 ✅ | Normalização por unidade | 500g × 1kg comparáveis **somente** quando o volume existir nos dois lados; senão, só mesma gramatura | M | US-14 |
| US-16 ✅ | Escopo em cascata: mesma loja (CNPJ) → todas as lojas → categoria | Cada resposta declara o escopo; teste cobre os três níveis e o fallback | M | US-14 |
| US-17 ✅ | Janela e robustez | Janela de 90 dias; promoção isolada não move a mediana (teste com outlier) | P | US-14 |
| US-18 ✅ | Cache de leitura do histórico | Segunda abertura da lista não relê todos os meses | P | US-14 |

## Épico E4 — Estimativa na lista

> **Status:** ✅ Entregue em 01–04/12/2026 (PR #19 e extensões #29–#36). A estimativa
> é estado derivado; o card `TotalEstimadoLista` foi removido e o preço estimado
> aparece no próprio item e no Projetado.

| ID | História | Critérios de aceite | Esf. | Depende |
|---|---|---|---|---|
| US-19 ✅ | **Total estimado** da lista | O preço estimado aparece no próprio item e no **Projetado** do painel/resumo (com `≈`); o card separado foi removido em 03/12. Sem histórico, nada aparece | M | E3 |
| US-20 ✅ | Rótulo de honestidade obrigatório | Componente único de rótulo; nenhuma tela exibe estimativa sem ele | P | US-19 |
| US-21 ✅ | Estimativa **por item** (opcional, não invasiva) | Dica ao lado do campo; campo nunca é preenchido à força; sem dados, nada aparece | M | US-19 |
| US-22 ✅ | Degradação por quantidade de notas | 0 nota → nada; 1 nota → "como na última vez"; 2+ → mediana. Testes dos três casos | P | US-19 |
| US-23 ✅ | Estimativa não interfere na autoridade financeira | Nenhum valor estimado é gravado no item; `removerCamposDeEstimativa`/`guardaSemantica` intactas (a guarda real; `stripFinancialFields` não existe) | P | US-21 |

## Épico E5 — Ciclo da lista

| ID | História | Critérios de aceite | Esf. | Depende |
|---|---|---|---|---|
| US-24 | "Repetir esta lista" no fim do ciclo | Copia itens (sem preços e sem status) para uma lista nova, com confirmação | M | E1 |
| US-25 | "Limpar para o próximo mês" | Zera status/quantidade, preserva nomes e categorias | P | US-24 |
| US-26 | Fechamento do mês já existente continua funcionando | Testes de fechamento atuais verdes após E1 | P | E1 |

## Fora de escopo (registrado para não voltar como zumbi)

- Orçamento/teto por categoria (Épico futuro, depende de E4).
- Comparação entre mercados ("onde está mais barato") — é consequência de E3, mas é feature própria.
- Alertas de preço ("subiu 12%") — depende de E3 e de notificação.
- Rateio por pessoa — exige autor no item (modelo novo).
- Qualquer IA externa/OCR de foto — não nesta frente.
