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
| E4 | Estimativa na lista (total, rótulo, por item, degradação, invariante) | US-19…US-23 | ✅ integrada (PR #19 + extensões #29–#36) |
| E1-1 | Compra imutável (itens fiscais na nota) | US-05 | ✅ em produção (PR #21) |
| E1-2 | Aba de metadados da nota | US-06 | ✅ em produção (PR #23) |
| E1-3 | Navegação nota a nota no mês | US-07 | ✅ em produção (PR #24) |
| E1-4 | Várias notas somadas no mês | US-08 | ✅ em produção (PR #25) |
| E1-5 | Trazer itens da compra para a lista | US-09 | ✅ em produção (PR #26) |
| 06 | Expansões revisadas de abreviação fiscal (piloto LoRA encerrado) | dicionário da NFC-e | ✅ em produção (PR #14/#15) |
| 07 | Transcrição fiscal de todo o piloto + reprocessamento dos nomes gravados | `expandirAbreviacaoFiscal` + script | ✅ código em produção (PR #37–#40); `--apply` pendente de autorização |

Detalhes em `05-CONTRATO-SPRINT.md`, `06-CONTRATO-SPRINT-2.md`, `Epicos/E2/`,
`Epicos/E3/`, `Epicos/E4/`, `Epicos/E1/` e `TODO-transcricao-fiscal.md`.

## 1. O que falta — por épico

| Épico | Tema | Sprints | Depende de |
|---|---|---|---|
| **E5** | Ciclo da lista (repetir, limpar, fechamento existente) | 3 | E1 ✅ |

**Total restante: 3 sprints.** E0, E1, E2, E3 e E4 estão entregues. Contrato por
história em `Epicos/INDICE.md`.

## 2. Ordem e por quê

```
E0 ✅ ──┬──▶ E1 ✅ ──▶ E5 (3)
        └──▶ E3 ✅ ──▶ E4 ✅
```

- **E5 é o único épico aberto.** Repetir/limpar a lista pressupõe a compra
  fechada e navegável, que o E1 entregou.
- **E0 → (E1 ∥ E3) → E4** foi cumprido: metadados primeiro, depois leitura da
  compra e base de preços em paralelo, e a estimativa por cima da base.
- **E2 foi antecipado** por decisão de produto porque era a dor visível
  (duplicata na conferência).

Ordem deliberada: **consertar antes de prever.** Estimar sobre um histórico
contaminado por duplicata produz número errado com cara de verdade.

## 3. Regras que valem para toda sprint

1. Uma sprint = um contrato = uma branch `sprint/NN-nome` a partir de `dev`.
2. PR para `dev` cedo (a branch de sprint não roda CI; só o PR).
3. Schema persistido: **dois PRs** — primeiro as rules aceitando os dois
   formatos, depois o app gravando o novo (janela §14 do `AGENTS.md`).
4. A estimativa é **derived state**: nunca é gravada. A guarda real é
   `removerCamposDeEstimativa`/`guardaSemantica` com `CAMPOS_DE_ESTIMATIVA`
   (`constantes/financeiro.ts`) — `stripFinancialFields` não existe.
5. Pendência descoberta no caminho vira entrada no `AGENTS.md` §11, não
   conserto de passagem.
