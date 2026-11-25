# Fluxo de branches

> Decisão vigente desde 25/11/2026. Complementa os gates do AGENTS.md §12.

## 1. O fato que manda em tudo

Dois workflows tratam `main` como **produção**:

| Workflow | Gatilho | Efeito |
|---|---|---|
| `ci.yml` (`deploy`) | push em `main` | `vercel deploy --prod` |
| `firestore-rules.yml` (`publicar`) | push em `main` | `firebase deploy --only firestore:rules` |

Portanto: **merge em `main` = release.** Qualquer modelo de branch tem que proteger
`main` disso, não o contrário.

## 2. O modelo

```
sprint/NN-nome ──PR──▶ dev ──PR/release──▶ main ──▶ produção (Vercel + rules)
      ▲                 │
      └── outra IA ─────┘
```

| Branch | Vive quanto | Recebe | Nunca recebe |
|---|---|---|---|
| `main` | para sempre | merge de `dev` (release) e `fix/*` (hotfix) | commit direto, branch de sprint |
| `dev` | para sempre | PRs de `sprint/*` e `fix/*` | commit de trabalho direto |
| `sprint/NN-nome` | 1 sprint | commits do sprint | merge de outra branch de sprint |
| `fix/descricao` | horas | correção urgente | — |

### Regras

1. **Uma branch por sprint**, saindo de `dev`: `sprint/01-compra-imutavel`, `sprint/02-apelido-aprendido`.
2. **Ninguém commita em `main` nem em `dev`.** Só merge por PR.
3. **`main` só recebe `dev`** (no fim do sprint) **ou `fix/*`** (produção quebrada).
4. **`dev` não acumula dois sprints.** Fechou o sprint → `dev → main` → `main → dev` (realinhamento).
5. **Uma branch, um dono.** Com dois agentes: cada um no seu worktree e na sua branch; um arquivo, um dono por vez.
6. **Sprint que mexe em schema** vira **dois PRs**: um só com `firestore.rules` (aceitando os dois formatos) e outro só com o app gravando o formato novo. Ver §4.

## 3. Buraco atual do CI (precisa de correção)

`ci.yml`:

```yaml
on:
  push:
    branches: [main]        # ← dev e sprint/** não rodam lint/typecheck/test/build
  pull_request:
    branches: [main]        # ← PR para dev não roda nada
```

Correção mínima (deploy continua exclusivo da `main`):

```yaml
on:
  push:
    branches: [main, dev, 'sprint/**']
  pull_request:
    branches: [main, dev]
```

O job `deploy` já está protegido por `if: github.ref == 'refs/heads/main'` — não muda.

`firestore-rules.yml`: trocar `codex/**` (legado) por `dev` e `sprint/**` no `push`, e
adicionar `dev` em `pull_request`. O job `publicar` também já é `main`-only.

## 4. Ordem de deploy quando o schema muda (janela §14)

`main` publica app **e** rules no mesmo push. Quando a forma do dado muda, isso quebra PWA
em cache. Ordem obrigatória:

1. **PR A** — só `firestore.rules`, aceitando esquema antigo **e** novo → `dev` → `main`
   (rules no ar, nada quebra).
2. **PR B** — app gravando nome novo e lendo os dois → `dev` → `main`.
3. **PR C** (depois da janela de 2 semanas) — remove o esquema antigo.

Nunca A e B no mesmo merge.

## 5. Comandos do dia a dia

```bash
# começar sprint
git switch dev && git pull
git switch -c sprint/01-compra-imutavel

# gates locais antes do PR (AGENTS.md §12)
npm run test && npm run lint && npm run typecheck
npm run build                      # obrigatório quando toca CSS/import

# fechar sprint
git switch dev && git pull
git merge --no-ff sprint/01-compra-imutavel
git push origin dev

# release (autorização explícita do usuário)
git switch main && git pull
git merge --no-ff dev
git tag -a v0.1 -m "Sprint 1 — compra imutável"
git push origin main --follow-tags
```

## 6. Pós-release

- **Rollback:** `vercel rollback` (ou reverter o merge) — a tag existe justamente para isso.
- **Realinhamento:** `git switch dev && git merge --no-ff main && git push origin dev`.
- **Rules não voltam sozinhas:** reverter código não reverte `firestore.rules` no Firebase.
  Rollback de rules é outro deploy explícito.

## 7. Ambiente (decisões pendentes)

| Assunto | Situação |
|---|---|
| **Banco é único** (mesmo projeto Firebase) | `dev` escreve na produção. Mitigação: salas de teste; emulador para rules. Não criar segundo projeto agora |
| **Preview de `dev`** | Só existe se a integração Git da Vercel estiver ativa (o CI atual só publica `main`). Se ativar, **adicionar o alias da branch em Authentication → domínios autorizados**, senão o login anônimo falha no preview |
| **Branch `codex/**`** | Naming legado de agente antigo; branches novas seguem `sprint/NN-nome` |
| **`backup-*`** | Manter (histórico de segurança), não usar como base de trabalho |
