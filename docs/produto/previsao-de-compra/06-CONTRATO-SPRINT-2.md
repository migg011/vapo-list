# Contrato — Sprint 2: apelido sob controle da casa

> Ler junto com `00-VISAO.md`, `01-DESCOBERTA.md`, `02-BACKLOG.md`,
> `05-CONTRATO-SPRINT.md` (o que já existe) e `docs/processo/FLUXO-DE-BRANCHES.md`.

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
