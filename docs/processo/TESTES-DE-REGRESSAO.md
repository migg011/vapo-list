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

## Fluxos completos no Chrome

`npm run test:fluxos` executa o navegador instalado com perfil temporário,
Firestore e autenticação nos emuladores. Nenhum caso usa o banco de produção
ou o perfil pessoal do navegador. Os cenários ficam em
`src/componentes/AplicacaoDeCompras/__tests__/fluxosDaAplicacao.e2e.ts`.

| Caso | Pré-condição e resultado esperado |
|---|---|
| Criar outra sala | Com uma sala ativa contendo itens, criar outra abre uma lista vazia e preserva a anterior. |
| Entrar e reentrar | Com dois usuários, entrar por código em letras minúsculas e reentrar preserva o vínculo; recarregar mantém a sala. |
| Código inválido ou inexistente | A tentativa explica o erro, mantém a sala atual e permite corrigir o código. |
| Mês vazio ou com pendências | A sala está carregada e conectada; a finalização explica o impedimento e não grava histórico. |
| Salvar e manter | Itens considerados resolvidos, período válido e conexão ativa; salvar mantém a lista por escolha e o histórico sobrevive à recarga. Um mês já salvo exige confirmação. |
| Mês anterior e sobrescrita | O usuário seleciona um mês passado; a confirmação sobrescreve exatamente esse período. |
| Salvar e limpar | O histórico é confirmado antes de oferecer a limpeza; limpar remove os itens e preserva o mês salvo. |
| Fechar sem conexão | A tentativa avisa o impedimento; após reconectar, o usuário consegue salvar. |
| Editar e remover item | Quantidade, preço e situação de compra são confirmados; recarregar preserva as alterações e a remoção. |
| Importar texto e exportar PDF | É possível revisar, cancelar sem importar, confirmar a importação e baixar um PDF pela interface móvel. |
| Ações da lista inteira | Marcar, desmarcar e excluir todos os itens persistem após recarga. |
| Convite por link | Abrir um convite com outra sala ativa troca o contexto e preserva o acesso após recarga. |
| URL de nota recusada | Uma URL fora da SEFAZ é recusada antes de consultar a API. |
| Fração, nome e pausa | Quantidade fracionária, renomeio e pausa/reativação preservam os dados após recarga. |
| Categoria personalizada | Criar categoria e mover um item preserva a escolha após recarga. |
| Nome da sala e tema | Renomear a sala e escolher o tema escuro persistem após recarga. |
| Colaboração | Uma mudança feita pelo participante aparece para o dono sem recarregar. |
| Duas abas | A mesma sala recebe e mostra alterações nas duas abas do mesmo usuário. |
| Criar item offline | O item fica pendente de sincronização, é enviado ao reconectar e permanece após recarga. |
| Sair e reentrar | A saída do convidado preserva os dados do proprietário e permite nova entrada. |
| Excluir sala compartilhada | A exclusão encerra a sessão do participante e o convite antigo deixa de abrir a sala. |
| Categoria escolhida na adição | A escolha explícita prevalece sobre a categoria automática e permanece após recarga. |
| Link de fechamento | Um código diferente da sala ativa bloqueia o fechamento e oferece abrir a sala correta; o link correspondente salva e preserva o mês já registrado após recarga. |
| Câmera | Com dispositivo simulado do Chrome e a política HTTP de produção, o vídeo inicia e todas as faixas de vídeo param ao fechar o leitor. |

O salvamento mensal exige sala carregada, conexão ativa, mês válido e não
futuro, pelo menos um item considerado e nenhuma pendência. Cancelar a
sobrescrita preserva o registro anterior. Manter ou limpar a lista é uma
decisão posterior à confirmação da gravação.

## Regras e exclusão

Os testes de `servicos/persistencia/__tests__/regrasDaJanela.test.ts` executam
as regras reais no emulador: autenticação, isolamento entre salas, validação
financeira, campos protegidos, preferências e recusa de acesso por vínculo
antigo quando o documento da sala já não existe.

`servicos/salas/__tests__/roomDeletion.test.ts` cobre a ordem da exclusão:
itens, histórico e participantes antes do documento da sala; uma falha na
remoção dos participantes preserva o documento principal; mais de 500
participantes são removidos em lotes. Os testes da sincronização verificam
que perda de permissão encerra a sessão uma única vez e falha temporária de
rede não a encerra.

A câmera desses testes é simulada. A disponibilidade de uma NFC-e real na
SEFAZ, câmera física e reconhecimento de voz dependem dos serviços e do
dispositivo utilizados; estes casos não equivalem a uma validação física.
