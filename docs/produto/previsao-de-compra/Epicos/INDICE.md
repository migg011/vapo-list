# Índice dos Épicos — Previsão de compra

> Estrutura: `Epicos/E{N}/README.md` (visão do épico) + `Sprint_X_US-YY_Titulo.md` (contrato de cada sprint).

---

## E0 — Fundação invisível (pré-requisito de E1, E3, E4)

| Sprint | História | Arquivo |
|---|---|---|
| 1 | US-01 | `E0/Sprint_1_US-01_CNPJ-UF.md` |
| 2 | US-02 | `E0/Sprint_2_US-02_MetadadosFirestore.md` |
| 3 | US-03 | `E0/Sprint_3_US-03_LocalStorageCache.md` |
| 4 | US-04 | `E0/Sprint_4_US-04_NotaNaoEscreveListaViva.md` |

> **Status:** Sprints 1–4 ✅ atendidas. US-01/US-02 entregues; US-03 registrada como
> **já atendida** (o anti-duplicata real lê `historico/{AAAA-MM}/notasFiscais[]` no
> Firestore — `nfce/registro.ts` não tem consumidor de produção) e US-04 entregue como
> teste de integração (`nfce/__tests__/integracaoListaViva.test.ts`). Detalhes em
> `AGENTS.md` §11.

---

## E1 — Compra imutável e metadados da nota

| Sprint | História | Arquivo |
|---|---|---|
| 1 | US-05 | `E1/Sprint_1_US-05_CompraImutavel.md` |
| 2 | US-06 | `E1/Sprint_2_US-06_AbaMetadados.md` |
| 3 | US-07 | `E1/Sprint_3_US-07_Navegacao.md` |
| 4 | US-08 | `E1/Sprint_4_US-08_SomaMes.md` |
| 5 | US-09 | `E1/Sprint_5_US-09_TrazerItens.md` |

> **Status:** ✅ **Entregue em 02/12/2026** (PRs #21–#27). Compra imutável com abas
> Metadados | Compra | Conferência no `ModalDeDetalheDoMes`, navegação nota a nota,
> soma das notas no mês e "Trazer itens" como ação explícita. Desvios conscientes
> registrados em `AGENTS.md` §11.

---

## E2 — Conferência aprendida

| Sprint | História | Status | Commit |
|---|---|---|---|
| 1 | US-10, US-11, US-12, US-13 | ✅ Concluída | `af0c7b6` |
| 2 | US-27, US-28 | ✅ Concluída | `8db4e24` |
| 2 (cont.) | US-29 | ✅ Concluída | `acac038` |

> **Status:** ✅ **Todas entregues e released** (`de3d1f9` → `main`). Ver `E2/README.md`.

---

## E3 — Base de preços (memória)

| Sprint | História | Arquivo |
|---|---|---|
| 1 | US-14 | `E3/Sprint_1_US-14_EstatisticaPreco.md` |
| 2 | US-15 | `E3/Sprint_2_US-15_NormalizacaoUnidade.md` |
| 3 | US-16 | `E3/Sprint_3_US-16_EscopoCascata.md` |
| 4 | US-17 | `E3/Sprint_4_US-17_JanelaRobustez.md` |
| 5 | US-18 | `E3/Sprint_5_US-18_CacheLeitura.md` |

> **Status:** ✅ Entregue (PR #18). Base de preços em `servicos/analises/` + hook em lote.

---

## E4 — Estimativa na lista

| Sprint | História | Arquivo |
|---|---|---|
| 1 | US-19 | `E4/Sprint_1_US-19_TotalEstimado.md` |
| 2 | US-20 | `E4/Sprint_2_US-20_RotuloHonestidade.md` |
| 3 | US-21 | `E4/Sprint_3_US-21_EstimativaPorItem.md` |
| 4 | US-22 | `E4/Sprint_4_US-22_Degradacao.md` |
| 5 | US-23 | `E4/Sprint_5_US-23_NaoInterfereFinanca.md` |

> **Status:** ✅ Entregue (PR #19). Estimativa é estado derivado, nunca persistida.

---

## E5 — Ciclo da lista

| Sprint | História | Arquivo |
|---|---|---|
| 1 | US-24 | `E5/Sprint_1_US-24_RepetirLista.md` |
| 2 | US-25 | `E5/Sprint_2_US-25_LimparProximoMes.md` |
| 3 | US-26 | `E5/Sprint_3_US-26_FechamentoExistente.md` |

> **Status:** ⬜ **Próximo épico** — E1 já entregue, pode começar por E5-1 (US-24).
> O contrato do E5-1 já traz o alerta sobre `adicionarItem` (arredonda quantidade).

---

## Ordem sugerida de execução

```
E0 ✅ ──┬──▶ E1 ✅ ──▶ E5 (3 sprints restantes)
        └──▶ E3 ✅ ──▶ E4 ✅
```

- **E0, E1, E2, E3 e E4 estão entregues.**
- **Resta o E5** (ciclo da lista): repetir a lista, limpar para o próximo mês e
  provar que o fechamento existente não regrediu.
- O E5 depende do E1, que já está fechado — pode começar imediatamente.

Total restante: **3 sprints** (E5-1, E5-2, E5-3).