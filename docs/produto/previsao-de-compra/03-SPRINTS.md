# Sprints — Previsão de compra e memória de preços

> Cada sprint termina com os gates do `AGENTS.md` §12: `npm run test` verde ·
> `npm run lint` limpo · `npx tsc -p tsconfig.app.json --noEmit` sem regressão ·
> `npm run build` verde. Sprint que toca schema persistido roda também
> `npm run validar:regras` (emulator, Java 21).
>
> Nenhum deploy (Vercel/Firebase) sem autorização explícita no ato.
>
> **Fonte de verdade da execução:** cada sprint tem seu contrato em
> `Epicos/E{N}/Sprint_X_US-YY_Titulo.md`, com escopo, arquivos permitidos,
> invariantes, critérios de aceite e riscos. O índice fica em
> `Epicos/INDICE.md`. Este arquivo dá só a visão de sequência.

## 0. O que já foi entregue

| Sprint | Tema | Histórias | Estado |
|---|---|---|---|
| 1 | Conferência aprendida | US-10, US-11, US-12, US-13 | ✅ em produção |
| 2 | Apelido sob controle da casa | US-27, US-28, US-29 | ✅ em produção |
| — | Ajuste da lista | destaque do **Escanear** ao terminar a lista | ✅ em produção (28/11/2026) |
| E0-1 | CNPJ e UF pela chave de acesso | US-01 | ✅ em produção (PR #8/#9) |
| E0-2 | Metadados da nota no Firestore | US-02 | ✅ em produção (PR #12/#13) |
| — | Expansões revisadas de abreviação | dicionário da NFC-e | ✅ em produção (PR #14/#15) |
| E0-3 | Cache do anti-duplicata (localStorage) | US-03 | ✅ atendida — ver `AGENTS.md` §11 |
| E0-4 | Nota não escreve na lista viva | US-04 | ✅ teste de integração (PR #17) |
| E3 | Base de preços (mediana, unidade, escopo, janela, cache) | US-14…US-18 | ✅ integrada (PR #18) |
| E4 | Estimativa na lista (total, rótulo, por item, degradação, invariante) | US-19…US-23 | ✅ integrada (PR #19) |

Detalhes em `05-CONTRATO-SPRINT.md`, `06-CONTRATO-SPRINT-2.md` e `Epicos/E2/`.

## 1. O que falta — por épico

| Épico | Tema | Sprints | Depende de |
|---|---|---|---|
| **E1** | Compra imutável e metadados da nota | 5 | E0 |
| **E5** | Ciclo da lista (repetir, limpar, fechamento existente) | 3 | E1 |

**Total restante: 8 sprints** (E1 5 + E5 3). E0, E3 e E4 entregues. Contrato por história em `Epicos/INDICE.md`.

## 2. Ordem e por quê

```
E0 (2) ──┬──▶ E1 (5) ──▶ E5 (3)
         └──▶ E3 (5) ──▶ E4 (5)
```

- **E0 primeiro** porque E1 e E3 leem os mesmos metadados (CNPJ, loja, data,
  itens) e sem eles tanto a compra imutável quanto a mediana ficam frágeis.
- **E1 e E3 podem andar em paralelo** depois de E0: um é leitura da compra,
  o outro é leitura do histórico.
- **E3 antes de E4**: estimar sem base de preço seria inventar número.
- **E5 depois de E1**: repetir/limpar a lista pressupõe a compra fechada e
  navegável.
- **E2 já está fechado** e é independente de E0 — foi antecipado por decisão de
  produto porque era a dor visível (duplicata na conferência).

Ordem deliberada: **consertar antes de prever.** Estimar sobre um histórico
contaminado por duplicata produz número errado com cara de verdade.

## 3. Regras que valem para toda sprint

1. Uma sprint = um contrato = uma branch `sprint/NN-nome` a partir de `dev`.
2. PR para `dev` cedo (a branch de sprint não roda CI; só o PR).
3. Schema persistido: **dois PRs** — primeiro as rules aceitando os dois
   formatos, depois o app gravando o novo (janela §14 do `AGENTS.md`).
4. A estimativa é **derived state**: nunca é gravada, e `stripFinancialFields`
   é a rede de segurança.
5. Pendência descoberta no caminho vira entrada no `AGENTS.md` §11, não
   conserto de passagem.
