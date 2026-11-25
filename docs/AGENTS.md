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

## 5. Onde está cada verdade

| Assunto | Arquivo |
|---|---|
| Regras normativas do código (idioma, camadas, proibições, fases) | `AGENTS.md` (raiz) |
| Arquitetura vigente do sistema | `docs/architecture/OPERATIONAL_ARCHITECTURE.md` |
| Fluxo de branches, deploy e ordem de schema | `docs/processo/FLUXO-DE-BRANCHES.md` |
| Produto: visão e regras de negócio da previsão de compra | `docs/produto/previsao-de-compra/00-VISAO.md` |
| Produto: o que existe no código, lacunas e armadilhas | `.../01-DESCOBERTA.md` |
| Produto: backlog por épico e história | `.../02-BACKLOG.md` |
| Produto: sequência de sprints | `.../03-SPRINTS.md` |
| Produto: estado real da `main` e o que falta | `.../04-ESTADO-ATUAL.md` |
| Produto: contrato da sprint em execução | `.../05-CONTRATO-SPRINT.md` |
| Glossário de renomeações | `docs/GLOSSARIO.md` |

## 6. Sprint atual

**Sprint 1 — conferência aprendida: concluída** em `sprint/01-conferencia-aprendida`
(`51bef7e` rules + `d57adc2` app). Critérios de aceite cumpridos; o que ficou de fora
(desaprender, apelido automático, leitura em tempo real) está registrado em
`docs/produto/previsao-de-compra/05-CONTRATO-SPRINT.md` §0 e em `AGENTS.md` §11.

**Próxima sprint — a definir com o usuário.** A ordem sugerida está em
`docs/produto/previsao-de-compra/04-ESTADO-ATUAL.md` §4: US-05/US-06 (compra imutável +
aba de metadados) e, junto, o desaprender do apelido. Nada começa antes de existir
contrato em `05-CONTRATO-SPRINT.md` (ou em um `06-` novo).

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
- Não copie regra da raiz para cá — aponte para ela. Duas fontes de verdade divergem.
- Se o conteúdo crescer, quebre em `docs/AGENTS/` e transforme isto em índice.
