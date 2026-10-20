# Análise da Reforma PT-BR — Fases 0 a 9

> Documento gerado em 20/10/2026, após a fase 9. Cobre os 26 commits da
> reforma (`227b82b` → `47527c7` na numeração original) e o estado final
> verificado.

## 1. Resumo

| | |
|---|---|
| Commits da reforma | **26** (todos em `main`, nenhum enviado até esta análise) |
| Commits do projeto no total | 370 (337 são o histórico original do app) |
| Diff acumulado | 431 arquivos · **+16.114 / −38.829 = −22.715 linhas** |
| `src/` | 357 → **253 arquivos** (−104) |
| Gates no HEAD | `tsc` **0 erros** · `lint` **0 erros** (3 warnings intencionais) · **62/62 arquivos de teste, 1.127 testes verdes** |

A reforma foi **liquidação de dívida**, não acúmulo: 24.418 linhas saíram em
dois commits isolados (16.436 de arquivos órfãos + 7.982 da integração com a
IA), e as 9 fases de renomeio têm saldo quase neutro — renomear não deve
crescer o código.

## 2. As fases

| # | Commit | Escopo | Δ linhas |
|---|---|---|---|
| 0 | `chore(fundacao)` | ESLint estrito, typecheck real no CI, workflows | liga a verificação (61 erros aparecem) |
| 0.5 | `chore(fundacao)` | `strict: true` ligado | 61 → 15 erros |
| — | `refator(limpeza)` | 99 arquivos órfãos removidos | **−16.436** |
| — | `test(fundacao)` | flaky de perf do `detectItemSegments` | +6 |
| — | `docs(reforma)` | GLOSSARIO (critério de nomenclatura) | +81 |
| 1 | `feat(erros)` | `servicos/erros/` — exceções estruturadas | +86 |
| 1 | `feat(persistencia)` | adaptador de schema (único ponto do Firestore) | +334 |
| 1 | `refator(persistencia)` ×2 | migra hooks/serviços/componentes para o adaptador | +131 |
| 2 | `refator(financeiro)` | domínio financeiro → PT-BR | +21 |
| 2.5 | `refator(financeiro)` | limpeza: comentários, BDD, abreviações | +76 |
| 3 | `refator(categorizacao)` | categorização → PT-BR | +33 |
| 4 | `refator(semantico)` | semântico → PT-BR | +47 |
| 4 | `refator(semantico)` | **remove a integração com a IA (decisão do usuário)** | **−7.801** |
| 5 | `refator(nfce)` | NFC-e → PT-BR | +41 |
| 6 | `refator(foraLinha)` | offline → PT-BR + `escreverNoFirestore` com objeto único | +72 |
| — | `teste(semantico)` | restaura 63 testes perdidos na fase 4 | +729 |
| — | `refator(comentarios)` | ~145 comentários em inglês → PT-BR | +43 |
| — | `teste(semantico)` | teste unitário do gravador (14 testes) | +244 |
| — | `teste(parseSimpleList)` | flaky de perf → medição em estado estacionário | +33 |
| 7 | `refator(ean)` | **cria `services/ean/` e `services/analises/`** | +484 |
| — | `teste(semantico)` | tira a dependência de rede da suíte | +51 |
| — | `refator(comentarios)` | corta comentários que diziam "o que" | −52 |
| 8 | `refator(biblioteca)` | `lib/`→`biblioteca/`, `contexts/`→`contextos/`, `utils/`→`utilitarios/` | −92 |
| 9 | `refator(ganchos)` | `hooks/`→`ganchos/` + **~230 linhas de código morto** | −187 |

Δ de um rename puro ≈ 0 (cada linha renomeada = 1 remoção + 1 inserção). Os
saldos positivos reais são os serviços novos (adaptador de persistência,
exceções, domínios `ean`/`analises`) e os testes novos.

## 3. O que a auditoria do meio da reforma encontrou

A auditoria (fases 7–9) não encontrou só estilo. Achou defeitos reais:

| Achado | Gravidade | Tratado |
|---|---|---|
| 174 testes apagados na fase 4 cobriam código que **sobreviveu** (15 funções sem cobertura) | alta | 5 arquivos de teste novos (63 testes) |
| Cálculo do subtotal replicado em 4 lugares, **divergente**: o PDF ignorava `totalPrice` negativo, a tela não | alta | fonte única em `analises/calculos.ts` |
| 4 arquivos de teste dependiam de **rede real** (o `semantico.test.ts` só gastava 7,3s esperando) | alta | fronteira mockada → 34ms |
| Padrão de EAN replicado em 6 lugares | média | 1 só, em `ean/constantes.ts` |
| `ingestNFCe` (~140 linhas) **inalcançável** | média | removido |
| API morta do `useFeedback` (mapa `MESSAGES` com 40 strings, 2 usadas) | média | removida |
| `ParsedItem.ean` gravado e nunca lido | média | removido |
| `ItemParseadoComSituacao` × `ItemAnalisado` — o mesmo tipo em dois lugares | média | unificado |
| `KEYS` do armazenamento: 4 chaves mortas e a 5ª usada **com a chave errada** | média | removido |
| Comentários em inglês em 3 domínios | baixa | ~145 traduzidos |
| Caractere chinês corrompido (`同步`) num comentário | baixa | corrigido |

A divergência do cálculo de subtotal é o achado mais relevante: **o app
mostrava um total na tela e outro no PDF** para o mesmo item.

## 4. Verificações da história

**Bisectabilidade** — cada commit foi testado com `tsc` na própria árvore:

- **25 de 26 commits verdes.**
- 1 vermelho: o commit da fundação, **por design**. Ele liga o typecheck, e
  ligá-lo **revela** os 61 erros que existem no código. Os três commits
  (liga → corrige 46 → apaga os órfãos com os 15 restantes) formam uma
  progressão deliberada; a mensagem do commit agora diz isso explicitamente.

**Contratos de dados preservados** — comparação campo a campo entre a árvore
pré-reforma e a atual, nos sites de escrita do Firestore e do `localStorage`:

- **Nenhum campo persistido removido ou renomeado.** `ownerId`,
  `customCategories`, `categorizationPreferences`, `status`, `ownerName` intactos.
- Coleções intactas: `salas`, `items`, `historico`, `participantes`,
  `product_mappings`, `semanticDictionary`.
- Chave do `localStorage` (`sharedListId`) preservada — renomeá-la apagaria a
  sala salva do usuário.

Dois erros meus durante a fase 9 foram **detectados por essa verificação** e
corrigidos antes do envio: o rename global tinha traduzido `ownerId` para
`idDoDono` e `removeItem` (do app) tinha colidido com `removeItem` (da API do
DOM). Ambos teriam quebrado produção e o `tsc` não pegaria — o que pegou foi
o teste de regressão temporal, que replica o formato do documento.

## 5. Pendências que ficam (AGENTS.md §11)

Nada foi corrigido "de passagem" (§7). As pendências são 12 blocos:

- **Regra de negócio em hook (§3.2):** `buildMonthSnapshot`/`getYearSummary`
  ainda no hook e duplicando `calcularSubtotalDoItem`; `generateListId` e o
  padrão da chave da sala; extração da chave de acesso duplicando
  `validarNfce.ts`; o slug da categoria.
- **Duplicações restantes:** o bloco de escrita otimista copiado 4×; a chave
  canônica de deduplicação em 4 lugares com semânticas diferentes; o literal
  `"outros"` 10× em vez de `CATEGORIA_DE_RESERVA`; `editVersion + 1` 3×.
- **Assinaturas (§4):** `useOperacoesDoItem` (6 args), `useGestaoDeCategorias`
  (9), `useGestaoDoHistorico` (6).
- **`catch {}` vazios (§6):** 8 nos ganchos.
- **Toasts:** 4 mecanismos (`ContextoDeAvisoSuperior`, `useFeedback`,
  `useAvisoDeFeedback`, shadcn `use-toast`) + `sonner` com 0 chamadas.
  `useAvisoDeFeedback` monta um toast **invisível**. Unificação é da fase 10.
- **Duplicata NFC-e:** a ingestão existe em 2 implementações; a morta foi
  removida, a de produção fica.
- **Segurança:** o **PAT está em claro na URL do remoto** — revogar.

## 6. Estado final

```
src/
├── biblioteca/     (init do firebase, auth, parser, utilitários de lote)
├── components/     → fase 10
├── constants/      → fase 10
├── contextos/      (avisos, integridade de sessão)
├── ganchos/        (nucleo/, itens/, modelos/, calculados/, ui/)
├── pages/          → fase 11
├── services/       (categorizacao/, ean/, analises/, semantico/, nfce/,
│                    financeira/, foraLinha/, persistencia/, erros/)
├── estilos/ · test/ · utilitarios/
```

A estrutura bate com o §3 do AGENTS.md, exceto `components/`, `pages/` e
`constants/`, que são as fases 10, 11 e 10.

**Próxima fase: 10** (componentes + unificação dos toasts e da duplicata NFC-e).
