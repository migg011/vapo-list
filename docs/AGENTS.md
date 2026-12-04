# AGENTS.md — Porta de entrada para agentes

> **Leia este arquivo inteiro antes de tocar em qualquer coisa.** Ele não substitui o
> `AGENTS.md` da raiz — ele diz **onde está cada verdade** e **em que ordem ler**.
>
> Este arquivo é versionado (vai para o GitHub). O `AGENTS.md` da raiz é local e está no
> `.gitignore`; ele continua sendo o contrato normativo. Se os dois divergirem, **a raiz
> vence** — e a divergência deve ser corrigida aqui.

---

## 1. O que é este projeto

Lista de compras colaborativa em tempo real, offline-first, que lê nota fiscal (NFC-e) e
organiza a compra da casa. Usuário cria/entra numa sala por código, adiciona itens por
texto, voz ou QR da nota, e o mês é fechado num histórico imutável.

**Em uma frase:** o app transforma nota fiscal em memória de compra — e a próxima evolução
é estimar quanto a lista vai custar antes de sair de casa.

**Fase atual:** reforma concluída (fases 0–15 em `AGENTS.md` §12); agora em **produto**, com
uma frente nova documentada em `docs/produto/previsao-de-compra/`.

## 2. Primeiros 10 minutos (checklist)

1. `git status` — nunca comece com árvore suja que não é sua.
2. `git branch --show-current` — você **não** deve estar em `main` nem em `dev`.
3. Ler o contrato da sprint atual (seção 6).
4. Ler a arquitetura vigente: `docs/architecture/OPERATIONAL_ARCHITECTURE.md`.
5. Rodar `npm run test` uma vez para saber o estado de partida.

## 3. Comandos

```bash
npm run dev            # servidor de desenvolvimento (porta 8080)
npm run test           # suíte completa (Vitest)
npm run test:watch     # suíte em watch
npm run lint           # ESLint (any = error)
npm run typecheck      # TypeScript real (tsconfig.app.json)
npm run build          # build de produção (obrigatório se tocar CSS/import)
npm run validar:regras # regras do Firestore no emulator (exige Java 21+)
vercel dev             # dev com as Functions (NFC-e)
```

**Gates de saída de qualquer tarefa** (AGENTS.md §12): `test` verde · `lint` sem erros ·
`typecheck` sem regressão · `build` verde. Tarefa que toca `firestore.rules` roda também
`validar:regras`.

> Falha local de `build` com `Acesso negado` do esbuild é problema conhecido de ambiente,
> não regressão. Confirme no CI antes de culpar o diff.

## 4. Fluxo de branches (obrigatório)

```
sprint/NN-nome ──PR──▶ dev ──release──▶ main ──▶ produção (Vercel + Firestore rules)
```

- **`main` = produção.** Todo push em `main` publica o site (`vercel deploy --prod`) **e**
  as regras do Firestore. Nunca commitar direto; só recebe `dev` ou `fix/*`.
- **`dev` = integração.** Recebe PRs de sprint; não recebe commit direto.
- **`sprint/NN-nome`** = onde você trabalha. Um sprint por branch, um dono por branch.
- Sprint que muda schema vira **dois PRs**: um só com `firestore.rules` (aceitando os dois
  formatos), outro só com o app gravando o formato novo. Nunca os dois no mesmo merge.

Detalhes e comandos: `docs/processo/FLUXO-DE-BRANCHES.md`.

### Ciclo de uma sprint, na prática

```bash
git fetch origin --prune
git switch -c sprint/NN-nome origin/dev
# ... trabalha, commita ...
git push -u origin sprint/NN-nome
# abre o PR para dev ANTES de terminar (ver abaixo)
```

Fechamento: **squash merge** do PR na `dev`; depois `dev` → `main` é o **release**
(publica Vercel + rules). Nada é commitado direto em `main` nem em `dev`.

### O que a sprint 1 ensinou (e não está óbvio no fluxo)

| Fato | Consequência prática |
|---|---|
| `push` roda CI **só** na `main`; `pull_request` roda em `dev` e `main` | **A branch de sprint é cega**: commits nela não passam por lint/teste/build. Abra o PR para `dev` cedo — é o único lugar onde o sprint é validado antes do merge |
| O `push` em `main` publica **site e rules** no mesmo evento | Se a sprint mexer em `firestore.rules`, prefira rules **aditivas** (aceitam os dois formatos) para a ordem do deploy não importar |
| `concurrency: cancel-in-progress` na mesma ref | Dois pushes seguidos = o primeiro run é cancelado; não é falha, não vale investigar |
| Squash reescreve os commits | `git branch -d` e `git branch --merged` dizem "não mergeada" — **falso positivo**. Confirme com `git diff --stat origin/sprint/NN origin/dev` (vazio = conteúdo idêntico) e apague com `-D` |
| PR mergeado não se apaga | O PR é o registro da revisão; fechar não apaga nada. O que se apaga é a **branch** |
| Contrato de sprint concluída permanece | `05-CONTRATO-SPRINT.md` é memória de decisão. Não apague nem reescreva; a próxima sprint nasce no `06-`/`07-` |

> Escolha de notificação (25/11/2026): o usuário só quer ser avisado de **falha na `main`**.
> Por isso `push` foi restrito à `main` e o `cancel-in-progress` entrou. Não devolva
> `dev`/`sprint/**` ao gatilho de `push` sem combinar antes — é o que gera rajada de
> notificação no celular.

## 5. Onde está cada verdade

> Índice completo do acervo: `docs/LEIA-ME.md`. Tudo em `docs/arquivo/` é histórico
> (marcado LEGADO) e não orienta código novo.

| Assunto | Arquivo |
|---|---|
| Regras normativas do código (idioma, camadas, proibições, fases) | `AGENTS.md` (raiz) |
| Arquitetura vigente do sistema | `docs/architecture/OPERATIONAL_ARCHITECTURE.md` |
| Fluxo de branches, deploy e ordem de schema | `docs/processo/FLUXO-DE-BRANCHES.md` |
| CI, segredos e publicação (Vercel + rules) | `docs/processo/INTEGRACAO-CONTINUA.md` |
| Convenção de commits | `docs/processo/CONVENCAO-DE-COMMITS.md` |
| Cenários de regressão protegidos | `docs/processo/TESTES-DE-REGRESSAO.md` |
| Produto: visão e regras de negócio da previsão de compra | `docs/produto/previsao-de-compra/00-VISAO.md` |
| Produto: o que existe no código, lacunas e armadilhas | `.../01-DESCOBERTA.md` |
| Produto: backlog por épico e história | `.../02-BACKLOG.md` |
| Produto: sequência de sprints | `.../03-SPRINTS.md` |
| Produto: estado real da `main` e o que falta | `.../04-ESTADO-ATUAL.md` |
| Produto: contrato da sprint concluída | `.../05-CONTRATO-SPRINT.md` (sprint 1) |
| Produto: contrato da sprint em execução | `.../06-CONTRATO-SPRINT-2.md` (sprint 2) |
| Produto: contratos das próximas sprints (por épico) | `.../Epicos/INDICE.md` |
| Glossário de renomeações | `docs/GLOSSARIO.md` |
| Documentos históricos (LEGADO) | `docs/arquivo/` |

## 6. Sprint atual

**Sprint 1 — conferência aprendida: integrada pelo PR #1**, commit `af0c7b6`.

**Sprint 2 — apelido sob controle da casa** (US-27/US-28 entregues no PR #3; US-29 concluída na continuação):
`docs/produto/previsao-de-compra/06-CONTRATO-SPRINT-2.md`. Escopo: US-27 desaprender
(obrigatória), US-28 lista do que a casa aprendeu (desejável), US-29 tempo real
(stretch). **Atenção:** o desaprender numa sala compartilhada exige mudar a rule de
`delete` de `isRoomOwner` para `isExistingRoomMember` — isso é afrouxamento de rules
(§8.4) e **só acontece com autorização explícita do usuário** (contrato §6).

US-27 e US-28 implementadas: 1.663 testes e 39 testes de rules verdes,
lint/typecheck/build verdes. Em 25/11/2026, o usuário autorizou explicitamente
qualquer membro da sala a esquecer apelidos, além do commit e PR para `dev`,
sem deploy. A exclusão continua recusada a quem não participa da sala.
Na sequência, o usuário autorizou concluir o release: squash do PR #2 para `dev`
e PR de `dev` para `main`, acionando a publicação automática do site e das rules.
Em 26/11/2026, o usuário solicitou concluir as pendências e publicar na `main`.
US-29 troca a leitura única pela assinatura `onSnapshot`: aprendizagem e remoção
refletem nos aparelhos da sala sem remontagem. A assinatura é cancelada na troca
de sala/desmontagem e eventos atrasados são ignorados. Não muda dados nem rules.

**Ajuste de 28/11/2026** (`sprint/02-ajustes-da-lista`, sobre a `main` publicada):
quando a lista está terminada (nenhum item pendente) e a nota ainda não foi lida na
rodada, o botão **Escanear** recebe uma borda elétrica pulsante e uma descrição
acessível; o destaque some ao processar a nota e volta na próxima rodada. É estado
local: não muda schema nem rules. Detalhes e gates no contrato §0.

---

**Sprint E0-1 — CNPJ/UF pela chave de acesso: entregue em `sprint/03-cnpj-uf` (PR #8/#9).**
Contrato em `docs/produto/previsao-de-compra/Epicos/E0/Sprint_1_US-01_CNPJ-UF.md`.
As funções puras de `nfce/chaveDeAcesso.ts` leem o CNPJ nas posições 7–20 e aceitam
o CNPJ alfanumérico (julho/2026).

**Extensão de 28/11/2026 (`sprint/04-nota-no-historico`):** no histórico do mês,
cada nota registrada ganhou **"Ver nota fiscal"** — CNPJ/UF/mês derivados da chave,
chave copiável, total, itens fiscais e link da SEFAZ (SP). É leitura pura, sem
schema novo. Contrato §10 do arquivo acima.

**Sprint E0-2 — metadados da nota no Firestore: implementada em `sprint/05-metadados-da-nota`.**
Contrato em `docs/produto/previsao-de-compra/Epicos/E0/Sprint_2_US-02_MetadadosFirestore.md`.
A nota gravada em `historico/{YYYY-MM}/notasFiscais[]` passou a carregar **loja e data de
emissão lidas do HTML da SEFAZ** (best-effort por rótulo/bloco do emitente), além de
CNPJ/UF derivados da chave. Os campos persistidos seguem os nomes PT-BR do schema
(`nomeDaLoja`, `dataDeEmissao`, `total`, `quantidadeDeItens`), e o mês da chave passou a ter
fonte única (`AAAA-MM`). A chave com CNPJ alfanumérico (julho/2026) é aceita pela validação
do QR Code e pelas gravações. `firestore.rules` não mudou; a validação aditiva de
`notasFiscais[]` nas rules fica como dívida registrada em `AGENTS.md` §11.

**Sprint `sprint/06-expansoes-revisadas` — expansões revisadas no piloto.** O dicionário
de abreviações (`src/servicos/nfce/expandirAbreviacaoFiscal.ts`) ganhou quatro expansões
revisadas em cupons reais — `Beb Refrig`, `Tradic`, `Cong` e `Instant` — com âncora de
posição (início/fim/qualquer) para não expandir dentro de palavra já completa
(`Instantâneo`, `Congelada`). O piloto LoRA foi encerrado: nos 22 pares reservados a trava
determinística acerta 21/22 sem nenhum aceite indevido, enquanto o Qwen original aceita
tudo e o LoRA troca marca/variante/medida. Por isso **o modelo não entra no runtime**; o
que entra é o resultado revisado dele. O fallback é estrutural: sem exatamente uma regra
revisada aplicável, o nome original é mantido. Detalhes e números em
`piloto-lora-local/README.md` (untracked).

**E0-3 decidida como já atendida (01/12/2026):** `nfce/registro.ts` não tem
consumidor de produção — o anti-duplicata real lê `historico/{AAAA-MM}/notasFiscais[]`
no Firestore, e o E0-2 já grava os metadados da nota ali. Reescrever o módulo morto
foi descartado com o usuário; a remoção fica registrada como fase própria no
`AGENTS.md` §11. O **E0-4** foi entregue como teste de integração
(`nfce/__tests__/integracaoListaViva.test.ts`): importar uma nota grava apenas no
histórico e deixa `salas/{sala}/items` intacta.

**E3 — base de preços (01/12/2026):** `src/servicos/analises/estatisticaDePreco.ts`
(mediana, faixa, contagem, janela e cascata de escopo), `normalizarPorUnidade.ts`,
`observacoesDePreco.ts` (histórico → observações) e `cacheDePrecos.ts`, com o hook de
lote `useEstatisticasDePrecoDaSala`. O cache mora no `armazenamento` local e invalida
pela versão do histórico na chave; o hook entrega o mapa por produto (o histórico já
vem carregado da sala).

**E4 — estimativa na lista (01/12/2026):** `src/servicos/analises/estimativaDaLista.ts`
monta a estimativa dos itens pendentes a partir do mapa de estatísticas do E3, e
`useEstimativaLista` orquestra o histórico da sala. `RotuloHonestidade` (texto exato
de quantas observações, escopo e data) e `EstimativaItem` (dica opt-in na `LinhaDeItem`,
só leitura) continuam na UI. Nada é gravado: a estimativa é estado derivado;
`removerCamposDeEstimativa` limpa qualquer sobra antes de uma escrita. Escopo padrão
`todasLojas` — a lista não sabe a loja da próxima compra. **Extensão de 03/12/2026:**
o card `TotalEstimadoLista` foi **removido**; o preço estimado passou a aparecer no
próprio item (ver abaixo).

**E1-1 — compra imutável (02/12/2026):** cada nota passou a guardar os seus
itens fiscais em `notasFiscais[].itens` (domínio + schema persistido + tradução),
separados da lista planejada. `CompraImutavel` mostra nome fiscal, quantidade,
preço unitário e total, sem nenhum controle de edição. Notas antigas, sem o
campo, continuam caindo na derivação por prefixo do id.

**E1-2 — aba de metadados (02/12/2026):** `AbaMetadadosNota` reúne loja, CNPJ
(formatado, dígitos no `title`), local, data, total, itens, chave copiável e
link do portal da SEFAZ. A aba "Metadados | Itens" mora no
`DialogoDaNotaFiscal`, não no `ModalDeDetalheDoMes` (que lista várias notas do
mês) — desvio consciente registrado no `AGENTS.md` §11. O link só aparece
quando a UF gravada bate com a da chave; cidade ainda não é capturada pelo
parser.

**E1-3 — navegação nota a nota (02/12/2026):** cada nota do mês virou um botão
no card do histórico, com loja, data, total e contagem; clicar (ou ativar pelo
teclado, já que é `<button>`) abre o `ModalDeDetalheDoMes` naquela nota, com as
abas **Metadados | Compra | Conferência**. O olho do mês continua abrindo o
resumo do mês inteiro. O `DialogoDaNotaFiscal` da E1-2 foi removido — o modal
absorveu a visão da nota, sem duas implementações do mesmo retrato.

**E1-4 — várias notas somadas no mês (02/12/2026):** ao registrar uma nota,
`totalSpent` e `totalProjected` do mês somam o total da nota sobre o que o mês
já tinha. O projetado deixou de vir da estimativa dos itens e usa a mesma base
do gasto, então três notas de R$ 150, R$ 80 e R$ 220 fecham o mês em R$ 450 nos
dois campos. Nenhuma nota funde itens com outra, e `firestore.rules` não mudou.

**E1-5 — trazer itens para a lista (02/12/2026):** a aba **Compra** ganhou o
botão "Trazer itens para a lista", que abre o `DialogTrazerItens` com todos os
itens fiscais desmarcados (Selecionar todos / Limpar seleção). Ao confirmar, cada
item escolhido nasce na lista viva com `status: "pending"`, quantidade e preço da
compra, nome planejado do apelido quando existe e categoria inferida (fallback
"outros"). Se o produto já está na lista, a quantidade é somada pelo mesmo
caminho causal das outras mutações e o preço do usuário é preservado. A compra
original é somente lida; a escrita passa pelo ponto único com a chave
`item:trazer:<chave>:<indice>`.

**Projetado com estimativa (03/12/2026):** o número **Projetado** exibido no
painel da lista e em "Resumo do Mês Atual" passou a somar os preços reais já
digitados **mais** a estimativa dos itens pendentes que ainda não têm preço
(`calcularProjetadoComEstimativa`, em `analises/estimativaDaLista.ts`). Quando há
parcela estimada, o valor aparece com `≈` e uma linha "inclui ≈ R$ X estimado".
**Preço estimado no item (03/12/2026):** cada produto pendente sem preço já
aparece na própria linha com o preço vindo do histórico (total com `≈` e, ao
expandir, o campo unitário preenchido em tom estimado/`≈`). O card separado
`TotalEstimadoLista` foi **removido**. O preço digitado pelo usuário sempre
vence; o valor estimado nunca é gravado. **Ajuste de 04/12/2026:** item com
`totalPrice` real (vindo de compra) não recebe `≈` nem estimativa no campo
unitário, e o campo expandido oferece o botão **"Usar estimativa"** — a única
ação que transforma a mediana em preço real, gravada pelo ponto único.
É estado **derivado só de tela**: o snapshot do mês continua lendo
`estatisticas.projected` (somente preços reais), então nenhum valor estimado é
persistido. A fonte da sugestão continua a mediana de 90 dias do E3 (decisão de
03/12/2026: não trocar por "última nota" isolada).

**Estimativa cobrindo todos os produtos (04/12/2026):** a busca de preço deixou
de exigir o fingerprint completo e virou uma cascata — apelido aprendido →
fingerprint exato → chave tolerante por tipo de produto (`analises/chaveToleranteDePreco.ts`,
reaproveitando `obterTipoDoProdutoParaComparacao`) e por produto sem
marca/variante/volume. A correspondência exata continua mandando; a tolerante só
entra quando a exata não tem base, e nunca normaliza unidade (uma unidade
planejada contra preço por quilo inventaria valor). As observações passaram a
ler `notasFiscais[].itens`, a fonte completa do E3, com o caminho por prefixo de
id apenas para notas antigas sem `itens`. Nada novo é gravado.

**E1-1 — compra imutável (02/12/2026):** cada nota passou a guardar os seus
itens fiscais em `notasFiscais[].itens` (domínio + schema persistido + tradução),
separados da lista planejada. `CompraImutavel` mostra nome fiscal, quantidade,
preço unitário e total, sem nenhum controle de edição. Notas antigas, sem o
campo, continuam caindo na derivação por prefixo do id.

**E1-2 — aba de metadados (02/12/2026):** `AbaMetadadosNota` reúne loja, CNPJ
(formatado, dígitos no `title`), local, data, total, itens, chave copiável e
link do portal da SEFAZ. A aba "Metadados | Itens" mora no
`DialogoDaNotaFiscal`, não no `ModalDeDetalheDoMes` (que lista várias notas do
mês) — desvio consciente registrado no `AGENTS.md` §11. O link só aparece
quando a UF gravada bate com a da chave; cidade ainda não é capturada pelo
parser.

**E1-3 — navegação nota a nota (02/12/2026):** cada nota do mês virou um botão
no card do histórico, com loja, data, total e contagem; clicar (ou ativar pelo
teclado, já que é `<button>`) abre o `ModalDeDetalheDoMes` naquela nota, com as
abas **Metadados | Compra | Conferência**. O olho do mês continua abrindo o
resumo do mês inteiro. O `DialogoDaNotaFiscal` da E1-2 foi removido — o modal
absorveu a visão da nota, sem duas implementações do mesmo retrato.

**E1-4 — várias notas somadas no mês (02/12/2026):** ao registrar uma nota,
`totalSpent` e `totalProjected` do mês somam o total da nota sobre o que o mês
já tinha. O projetado deixou de vir da estimativa dos itens e usa a mesma base
do gasto, então três notas de R$ 150, R$ 80 e R$ 220 fecham o mês em R$ 450 nos
dois campos. Nenhuma nota funde itens com outra, e `firestore.rules` não mudou.

**E1-5 — trazer itens para a lista (02/12/2026):** a aba **Compra** ganhou o
botão "Trazer itens para a lista", que abre o `DialogTrazerItens` com todos os
itens fiscais desmarcados (Selecionar todos / Limpar seleção). Ao confirmar, cada
item escolhido nasce na lista viva com `status: "pending"`, quantidade e preço da
compra, nome planejado do apelido quando existe e categoria inferida (fallback
"outros"). Se o produto já está na lista, a quantidade é somada pelo mesmo
caminho causal das outras mutações e o preço do usuário é preservado. A compra
original é somente lida; a escrita passa pelo ponto único com a chave
`item:trazer:<chave>:<indice>`.

Nenhuma sprint começa sem contrato em `05-`/`06-`/`Epicos/E{N}/Sprint_X_US-YY.md`.

## 7. O que nunca fazer (resumo do contrato da raiz)

- ❌ Escrever no Firestore fora do ponto único (`escreverNoFirestore`).
- ❌ Deixar IA/payload tocar `quantidade`, `preco` ou `precoTotal`.
- ❌ Identificador em inglês fora da lista fechada; acento em identificador.
- ❌ `any`, `as any`, `catch {}`, `return null` silencioso, `console.log` de debug.
- ❌ Regra de negócio em componente ou hook de UI (vai para `src/servicos/`).
- ❌ Afrouxar `firestore.rules` sem ordem explícita do usuário.
- ❌ Remover, skipar ou enfraquecer teste.
- ❌ Commitar `node_modules/`, `dist/`, `.env*`, o `AGENTS.md` da raiz, `backup/`.
- ❌ Deploy (`vercel`, `firebase deploy`) ou script de migração sem autorização no ato.

## 8. Convenções que mais causam retrabalho

| Tema | Regra prática |
|---|---|
| Idioma | Tudo em PT-BR: variáveis, funções, tipos, arquivos, mensagens de erro |
| Nomenclatura | Componente/tipo = `PascalCase`; função/variável = `camelCase`; constante = `MAIÚSCULAS` |
| Tamanho de função | Máximo 3 argumentos; acima disso, um objeto de configuração tipado |
| Erros | Falha = exceção de `src/servicos/erros/`; status de fluxo = união discriminada |
| Testes | `__tests__/` do domínio, descrições em PT-BR (BDD) |
| Commit | Conventional Commits com scope PT-BR: `feat(compras): ...` |
| Comentário | Só o "porquê"; nunca o "o que" |

## 9. Trabalho com mais de um agente

- **Um arquivo, um dono por vez.** Verifique `git status` antes de editar.
- `docs/` é território de documentação; código é de quem está na sprint.
- `piloto-lora-local/` está untracked e **não pertence** a esta frente — não commitar.
- Se encontrar dívida fora do escopo: registre em `AGENTS.md` §11 e siga.
- Se encontrar trabalho de outro agente em andamento: **não sobrescreva**; pergunte.

## 10. Como este arquivo deve ser mantido

- É documentação viva: atualize a seção 6 quando a sprint mudar.
- Mudou o fluxo de branches ou de CI? Atualize a **§4 aqui** e o
  `docs/processo/FLUXO-DE-BRANCHES.md` — este arquivo é o que o agente lê primeiro.
- Não copie regra da raiz para cá — aponte para ela. Duas fontes de verdade divergem.
- Se o conteúdo crescer, quebre em `docs/AGENTS/` e transforme isto em índice.
