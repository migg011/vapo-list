# Testes de regressão

Os testes de regressão preservam comportamentos existentes após correções e
refatorações. A seleção desta rodada prioriza perda de itens, isolamento por
sala e valores financeiros, seguindo a
[referência da IBM](https://www.ibm.com/br-pt/think/topics/regression-testing).

## Cenários acrescentados

| Área | Comportamentos protegidos |
|---|---|
| Importação em lote | Falha libera a trava; nova tentativa mantém o documento da nota; importação concorrente é recusada; troca de sala usa as referências atuais; quantidade por peso chega intacta à escrita; item inválido não bloqueia o seguinte. |
| Totais e relatórios | Total zero prevalece sobre preço unitário; comprados, pendentes e ignorados contribuem corretamente; marcar comprado preserva o projetado; categoria removida não perde valores; total inválido é recalculado com quantidade fracionária. |
| Reconciliação financeira | Frações abaixo e acima de um preservam o peso; quantidade usa três casas; total usa duas; edição de preço recalcula o total de produtos por peso. |

São 16 novos casos automatizados e um caso anterior corrigido: a expectativa
de arredondar 3,7 kg para 4 kg contrariava o contrato de quantidade fracionária.
O teste de importação reproduziu o defeito antes da correção: 0,97 kg a
R$ 10/kg eram gravados com total de R$ 10 em vez de R$ 9,70.
Na importação, Firestore e o ponto único
de escrita são simulados; validação e reconciliação financeira executam o
código real. Nos totais, os cálculos são reais. Estes testes não validam a
interface completa nem a reprodução da fila no IndexedDB, que têm suítes próprias.

## Execução

Para executar os três arquivos desta rodada, incluindo os casos anteriores:

```bash
npm run test -- src/ganchos/itens/__tests__/useImportacaoEmLote.test.tsx src/servicos/analises/__tests__/regressaoDosTotais.test.ts src/servicos/financeiro/__tests__/caosDoReconciliador.test.ts
```

Antes de entregar uma alteração, execute também os testes dos domínios
afetados e os comandos obrigatórios do projeto:

```bash
npm run test
npm run lint
npm run typecheck
```

Ao corrigir um defeito, acrescente um caso com a entrada que o reproduz e
asserções sobre o resultado esperado. Ele deve falhar sem a correção e
passar com ela, sem depender de rede ou tempo real.
