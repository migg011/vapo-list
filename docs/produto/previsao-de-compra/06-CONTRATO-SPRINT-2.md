# Contrato — Sprint 2: apelido sob controle da casa

> Ler junto com `00-VISAO.md`, `01-DESCOBERTA.md`, `02-BACKLOG.md`,
> `05-CONTRATO-SPRINT.md` (o que já existe) e `docs/processo/FLUXO-DE-BRANCHES.md`.

## 0. Estado da implementação (25/11/2026)

US-27 e US-28 concluídas em `sprint/02-apelido-sob-controle`, revisadas no
[PR #2](https://github.com/migg011/vapo-list/pull/2) para `dev`. Em 25/11/2026, o usuário autorizou explicitamente
qualquer membro da sala a esquecer apelidos e autorizou o commit e a abertura
do PR, sem deploy. A permissão da §6 está aprovada e validada no emulador;
quem não participa da sala continua sem poder excluir apelidos.

**Release autorizado na sequência:** o usuário solicitou concluir a sprint e
fazer o merge na `main`. O fluxo é squash do PR #2 para `dev`, seguido de PR
de `dev` para `main`. Esse último merge aciona os deploys automáticos da Vercel
e das rules do Firestore. A restrição anterior de "sem deploy" foi substituída
por essa autorização de release; nenhuma migração de dados faz parte da sprint.

- O botão da linha aprendida envia a chave determinística, não o nome fiscal.
- Esquecer atualiza o mapa local, trava ações concorrentes e ignora retornos de
  outra sala. Falha mantém o mapa e produz degradação + aviso em português.
- Nota, cópia da lista, correspondência e valores financeiros permanecem intactos.
- O bloco recolhível lista os pares e permite esquecer cada um.
- A fila não funde uma exclusão com uma criação, nem transforma uma nova
  aprendizagem em exclusão ao reaprender antes da reconexão.

**Justificativa das correções dos testes:** o cenário aprendido usava um apelido
para biscoito com planejamento de leite e uma chave escrita manualmente, diferente
da chave real. Os testes agora usam o par consistente e a chave do domínio,
abrem as seções antes de procurar botões e consultam a lista, não o `summary`.
A ausência de "Desfazer" é testada sem vínculo da nota; um teste separado prova que
o vínculo explícito continua desfazível mesmo depois de esquecer. O teste do
serviço executa o callback `escritaDireta`: o mock do ponto único apenas
enfileirava e, portanto, não chamaria o SDK sozinho.

**Validação local:** `npm run test` — 115 arquivos / 1.663 testes verdes;
`npm run lint` e `npm run typecheck` limpos; `npm run build` verde;
`npm run validar:regras` — 39/39 no emulador local, com Java 21 e CLI já em cache.
O emulador precisou executar fora do sandbox para abrir suas portas locais.
Esses gates foram executados antes do release. A publicação segue o fluxo
autorizado acima; nenhuma migração de dados foi executada.

**US-29 ficou adiada na primeira entrega**, publicada pelo PR #3 (`d139da2`).

### Continuação — US-29 (26/11/2026)

O usuário solicitou concluir as pendências e publicar na `main`. A leitura
`carregarApelidos` recebe uma configuração tipada e usa `onSnapshot`, devolvendo
a função de cancelamento. Cada atualização substitui o mapa da sala, incluindo
aprendizagens, alterações e remoções recebidas de outros aparelhos.

O gancho cancela a assinatura ao trocar de sala ou desmontar, ignora eventos e
falhas atrasadas (inclusive após voltar à mesma sala) e mantém o último mapa
válido quando a leitura falha. Falhas de início e da assinatura são tratadas
como erro de persistência e registradas como degradação em português.

Os testes anteriores de leitura foram adaptados do retorno de uma promessa para
as emissões da assinatura, preservando as verificações de caminho, conversão,
documento corrompido e banco ausente. Novos testes cobrem emissões sucessivas,
cancelamento, erros estruturados, duas instâncias da sala e isolamento de eventos.
Nenhum campo financeiro, schema persistido ou regra de acesso foi alterado.

**Gates da continuação:** 115 arquivos / 1.672 testes verdes em `npm run test`;
`npm run lint`, `npm run typecheck` e `npm run build` verdes. As rules não mudam,
portanto esta continuação não requer novo deploy de rules nem migração.

### Ajuste — destaque do scanner na lista concluída (28/11/2026)

Na branch `sprint/02-ajustes-da-lista`, sobre a `main` já publicada. Quando a lista
atual não tem nenhum item pendente (todos comprados ou pausados) e a nota ainda não
foi lida nesta rodada, o botão **Escanear** ganha uma **borda elétrica pulsante**
("borda de trovão") e uma descrição acessível (`title`). É um convite visual: a
compra terminou, falta registrar a nota.

- A decisão é local e transitória: não muda schema, rules, dados nem valores
  financeiros. Lista vazia não destaca (`total > 0`).
- O destaque some quando `processarLeitura` conclui com sucesso (nota encaminhada
  para Finalizar mês). Um item novo ou desmarcado reabre a rodada e permite o
  destaque voltar quando a lista terminar de novo.
- `prefers-reduced-motion: reduce` desliga a animação e mantém um contorno estático.
- O teste `coalescenciaDaRemocao.test.ts` guarda a correção da fila (uma remoção
  pendente não pode ser fundida com um `setDoc` da mesma chave).
- Nenhuma edição de apelido entra nesta fase: o caminho continua sendo esquecer e
  confirmar de novo (fora de escopo desde a §10).

**Gates do ajuste:** 117 arquivos / 1.678 testes verdes; `npm run lint`,
`npm run typecheck` e `npm run build` limpos; `npm run validar:regras` — 39/39 no
emulador local (Java 21).

## 1. Contexto (por que esta sprint)

A sprint 1 ensinou a casa a aprender: confirmado o par `produto fiscal → produto
planejado`, as próximas notas casam sozinhas e **nem mostram "Desfazer"** (não há vínculo
daquela nota para desfazer; existe um apelido).

Isso resolve a repetição — e cria um risco novo: **um apelido errado contamina todas as
notas seguintes, para sempre**. Hoje não existe caminho, na UI nem na API, para esquecer
um aprendizado; e as rules só autorizam `delete` ao dono da sala, então nem um membro
comum conseguiria. Enquanto isso existir, qualquer estimativa futura é calculada sobre um
histórico com pares errados — e previsão errada com cara de verdade é pior que nenhuma.

## 2. Objetivo

> O que a casa aprendeu, a casa pode esquecer — e a próxima compra volta a perguntar.

## 3. Escopo

| ID | Entrega | Prioridade |
|---|---|---|
| US-27 | **Desaprender** um apelido: remover o documento da sala e refletir na conferência imediatamente | obrigatória |
| US-28 | Ver o que a casa aprendeu: lista recolhível dos pares da sala, com ação por linha | desejável |
| US-29 | Apelidos em tempo real: aprender/esquecer em um aparelho reflete no outro sem remontar a sala | stretch (só se 27 e 28 fecharem verde) |

## 4. Modelo de dados

**Nenhum campo novo, nenhuma migração.** Desaprender é `deleteDoc` no mesmo documento
`salas/{salaId}/apelidos/{chave}` — o caminho e a chave já existem.

Regras de negócio que valem para o desaprender:

1. Esquecer remove **só o apelido**. Não apaga item, nota, histórico nem a
   `correspondencia` da nota aberta.
2. A confirmação da **nota aberta** continua válida e desfazível pelo caminho que já
   existe. Esquecer o apelido e desfazer a nota são ações independentes.
3. Esquecer é idempotente: repetir não falha e não cria nada.

## 5. Comportamento exigido

1. **Serviço** `esquecerApelidoDeProduto({ idDaSala, chaveFiscal })` em
   `servicos/salas/apelidosDeProduto.ts`, passando pelo **ponto único** de escrita
   (`escreverNoFirestore`, `operacao: "deleteDoc"`, `escritaDireta` com `deleteDoc`,
   `chaveDeDeduplicacao: "apelido:<sala>:<chave>"`), igual ao caminho de gravação.
2. **UI na linha aprendida:** a linha `confirmado` com `aprendido` passa a oferecer
   "Esquecer este aprendizado" (o botão "Desfazer" continua ausente — não há vínculo
   desta nota). Ao esquecer, a linha recalcula na hora: volta a `encontrado` se o nome
   casar exatamente, `conferir` se houver candidatos, `semCorrespondencia` se não houver.
3. **Estado local coerente:** o mapa em `useComprasPreservadas` perde a entrada sem
   esperar recarregar. Mesma trava de sala do estado atual (`idDaSala` junto do mapa).
4. **Falha ao esquecer** não derruba a tela: `registrarDegradacao`
   (módulo `"ApelidosDeProduto"`, chave estável `"esquecer-apelido"`) + aviso PT-BR de
   erro pelo contexto de aviso. O mapa local **não** muda quando a remoção falha.
5. **US-28 (se couber):** bloco recolhível "O que esta casa aprendeu" com
   `rotuloFiscal → nomePlanejado` e o botão de esquecer por linha. Vazio → o bloco não
   aparece. Não é tela nova: mora junto da conferência, que já recebe `apelidos`.
6. **US-29 (stretch):** trocar `getDocs` por `onSnapshot` em `carregarApelidos`
   mantendo a cancela de assinatura, o guard de `idDaSala` e a degradação na falha do
   listener. Se não fechar com teste, **não entrega** — fica registrado em §11.

## 6. ⚠️ Decisão que precisa de autorização explícita do usuário

**Autorizada em 25/11/2026:** “Sim, autorizo qualquer membro da sala a esquecer
apelidos.” A autorização inclui registrar a decisão, fazer o commit e abrir PR
para `dev`, **sem deploy**. O trecho abaixo documenta a mudança aprovada.

Hoje: `allow delete: if isAuthenticated() && isRoomOwner(salaId);`

Para o desaprender funcionar numa sala compartilhada, **qualquer membro** precisa poder
esquecer um apelido (o aprendizado é da casa, não do dono). Isso é um **afrouxamento de
rules** (§8.4) e **não pode ser feito por conta própria**:

```diff
-        allow delete: if isAuthenticated() && isRoomOwner(salaId);
+        allow delete: if isAuthenticated() && isExistingRoomMember(salaId);
```

Enquanto a autorização não vier, a alternativa é entregar US-27 **só para o dono** e
avisar na UI. Qualquer uma das duas precisa de teste no emulador.

## 7. Invariantes que não podem ser quebradas

- ❌ Nenhum campo financeiro (`qty`, `price`, `totalPrice`, `financialIntegrity`) tocado.
- ❌ Nenhuma escrita fora de `escreverNoFirestore`.
- ❌ Nenhum componente importando Firebase/persistência (§3.1).
- ❌ Nenhum `any`, `catch {}`, `return null` silencioso, `console.log`.
- ❌ Nenhum identificador em inglês (§2); nada de acento em identificador.
- ❌ Nenhum teste removido, skipado ou enfraquecido.
- ❌ Desaprender **não** apaga item, nota, histórico nem `correspondencias`.
- ❌ `versaoAutoridade`/`versaoSemantica`/`versaoEdicao` seguem monotônicas.

## 8. Arquivos que esta sprint pode tocar

| Arquivo | Mudança esperada |
|---|---|
| `src/servicos/salas/apelidosDeProduto.ts` | `esquecerApelidoDeProduto` + validação da chave |
| `src/servicos/salas/__tests__/apelidosDeProduto.test.ts` | casos de remoção/idempotência/falha |
| `src/ganchos/modelos/useComprasPreservadas.ts` | orquestrar o esquecer e atualizar o mapa |
| `src/ganchos/modelos/__tests__/useComprasPreservadas.test.tsx` | fluxo completo |
| `src/componentes/ComparacaoDaCompra/ComparacaoDaCompra.tsx` (+ `.module.css`) | botão "Esquecer" na linha aprendida; bloco US-28 |
| `src/componentes/ComparacaoDaCompra/__tests__/ComparacaoDaCompra.test.tsx` | ação presente/ausente |
| `src/componentes/PainelDeNotasFiscais/…`, `ModalDeDetalheDoMes/…`, `TelaDeHistorico/…`, `TelaDeFinalizarMes/…` | repassar o callback (só fiação) |
| `firestore.rules` + `regrasDaJanela.test.ts` | **apenas** com a autorização da §6 |

**Não tocar:** estimativa, preço, CNPJ, metadados, `esquema.ts`/`traducao.ts`
(nada muda de forma), `reconciliarListaComNfce` (segue órfão, ver `04-ESTADO-ATUAL.md` §3).

## 9. Critérios de aceite (testáveis)

1. Esquecer remove exatamente **um** documento de `salas/{sala}/apelidos`.
2. Esquecer duas vezes não lança (idempotente).
3. Depois de esquecer, a mesma nota volta a `conferir` (ou `encontrado`, se o nome casar
   exatamente) — prova de que o aprendizado era o que decidia.
4. Esquecer **não** remove a `correspondencia` da nota aberta nem altera seus itens.
5. Falha simulada na remoção: o mapa local permanece, a tela não quebra e a falha vira
   registro de degradação.
6. Esquecer na sala A não toca o apelido da sala B.
7. Nenhum valor financeiro muda em nenhum cenário.
8. Rules no emulador: membro esquece; não-membro é recusado (com a redação aprovada na §6).

## 10. Fora de escopo

- Editar o apelido (renomear o plano): o caminho é esquecer e confirmar de novo.
- Apelido automático por confiança, fingerprint fiscal como chave.
- Tela de configurações, histórico de versões do apelido.
- Qualquer coisa de E0/E3/E4/E5 (metadados, preço, estimativa).

## 11. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build          # obrigatório: toca componentes/CSS
npm run validar:regras # obrigatório se firestore.rules mudar
```

Verde nos cinco (quatro se as rules não mudarem). Commit em Conventional Commits com
scope PT-BR (`feat(compras): permite esquecer apelido aprendido`). PR para `dev`, nunca
push direto em `main`/`dev`.

## 12. Riscos conhecidos e mitigação

| Risco | Mitigação |
|---|---|
| Usuário esquece por engano e perde o aprendizado | A ação é da linha, com texto explícito; reconfirmar recria na hora |
| Afrouxar `delete` sem pensar | Bloqueado na §6: só com autorização explícita e teste no emulador |
| Apelido recriado logo após esquecido (corrida entre aparelhos) | Último a escrever vence, como hoje; sem histórico nesta fase |
| `onSnapshot` vazando assinatura | Cancela no cleanup; teste do hook com desmontagem |
