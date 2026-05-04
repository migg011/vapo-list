# Configuração de CI/CD

Este projeto usa GitHub Actions para automação de validação e deploy.

## Visão Geral do Pipeline

```
┌─────────────┐    ┌────────────┐    ┌──────────────┐
│   PUSH/PR   │───▶│  VALIDATE   │───▶│ BUILD        │
└─────────────┘    └────────────┘    └──────────────┘
                            │              │
                   ┌────────┴──┐          │
                   │ Lint      │          │
                   │ TypeCheck │          │
                   │ Tests     │          │
                   └───────────┘          ▼
                                     ┌────────────┐
                                     │  DEPLOY    │
                                     └────────────┘
```

## Jobs do Pipeline

| Job | Descrição | Necessário para Deploy |
|-----|-----------|----------------------|
| `lint` | ESLint validation | ✓ |
| `typecheck` | TypeScript validation | ✓ |
| `test` | Vitest tests | ✓ |
| `build` | Vite production build | ✓ |
| `firestore-rules` | Valida regras (se alteradas) | Opcional |
| `deploy` | Deploy Vercel | ✓ |
| `deploy-firestore` | Deploy regras (se alteradas) | Opcional |

## Secrets Necessários

Para o pipeline funcionar corretamente, configure os seguintes secrets no repositório GitHub:

### 1. VERCEL_TOKEN (Obrigatório)

**Para que serve:** Autenticar com a Vercel para fazer deploy automático.

**Como obter:**
1. Acesse [Vercel Tokens](https://vercel.com/account/tokens)
2. Crie um novo token com nome descritivo (ex: `GitHub Actions CI`)
3. Copie o token

**Configurar no GitHub:**
1. Vá para o repositório → Settings → Secrets and variables → Actions
2. New repository secret
3. Nome: `VERCEL_TOKEN`
4. Valor: Seu token

### 2. FIREBASE_PROJECT_ID (Obrigatório para Firestore)

**Para que serve:** ID do projeto Firebase para deploy das regras.

**Como obter:**
1. Acesse [Firebase Console](https://console.firebase.google.com)
2. Selecione seu projeto
3. O ID está nas configurações do projeto (ex: `smartshoppinglist-efc2f`)

**Configurar:**
1. Settings → Secrets and variables → Actions
2. New repository secret
3. Nome: `FIREBASE_PROJECT_ID`
4. Valor: Seu ID do projeto

### 3. FIREBASE_TOKEN (Opcional para Firestore)

**Para que serve:** Token de autenticação do Firebase CLI para deploy das regras.

**Como obter:**
1. Instale Firebase CLI: `npm install -g firebase-tools`
2. Faça login: `firebase login`
3. Gere token: `firebase login:ci`
4. Copie o token gerado

**Configurar:**
1. Settings → Secrets and variables → Actions
2. New repository secret
3. Nome: `FIREBASE_TOKEN`
4. Valor: Seu token

## Configuração do Repositório

### Variáveis de Ambiente

O pipeline também usa as seguintes variáveis (não precisam de secrets):

```yaml
NODE_VERSION: '20'  # Versão do Node.js usada
```

## Como Testar o Pipeline

### Teste Local

Antes de fazer push, você pode validar localmente:

```bash
# Lint
npm run lint

# TypeScript
npm run typecheck

# Testes
npm run test

# Build
npm run build
```

### Trigger do Pipeline

O pipeline é executado automaticamente quando:

1. **Push para `main`** - Valida → Build → Deploy automático
2. **Pull Request para `main`** - Valida → Build (sem deploy)

### Verificando Status

Após fazer push, você verá:
1. **Checks no commit** - Verde (✓) se passou, Vermelho (✗) se falhou
2. **Actions tab** - Detalhe de cada job
3. **Deploy status** - Link para o deploy na Vercel

## Fluxo em Caso de Falha

### Se Lint Falhar
- Código com erros de estilo/formatação
- Corrija com `npm run lint` ou configure auto-fix

### Se TypeScript Falhar
- Erros de tipo não resolvidos
- Corrija os erros mostrados no output

### Se Testes Falharem
- Testes unitários quebraram
- Corrija os testes ou o código que quebrou

### Se Build Falhar
- Erro de compilação
- Verifique erros de TypeScript ou dependências

**Importante:** O deploy **NÃO** acontece se qualquer etapa falhar. Isso garante que código quebrado nunca vai para produção.

## Configuração Adicional

### Vercel Project Linking

Na primeira vez que o deploy rodar, a Vercel pode pedir para você confirmar o projeto. Isso é normal.

### Ramo de Produção

O deploy automático acontece apenas para `main`. Para criar um ambiente de staging, você pode:
1. Criar branch `staging`
2. Adicionar condição no workflow:
   ```yaml
   if: github.ref == 'refs/heads/staging'
   ```

## Troubleshooting

### "VERCEL_TOKEN" is not defined
- Secrets não foram configurados corretamente
- Configure em Settings → Secrets and variables → Actions

### Build passa localmente mas falha no CI
- Verifique se está usando `npm ci` ( limpa install)
- Pode haver diferença de versão Node
- Limpe node_modules e faça novo install

### Deploy não acontece
- Verifique se o push foi para `main`
- Checks passaram sem erros?
- Secrets estão configurados?

## Links Úteis

- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Vercel GitHub Integration](https://vercel.com/docs/concepts/git)
- [Firebase CLI Documentation](https://firebase.google.com/docs/cli)