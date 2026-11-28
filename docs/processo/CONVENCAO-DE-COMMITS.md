# Padrão de Commits

Este projeto segue a **Conventional Commits** specification para garantir histórico claro e versionamento automático.

## Formato

```
<type>(<scope>): <description>

<body>

<footer>
```

## Tipos

- **feat**: Nova funcionalidade
- **fix**: Correção de bug
- **refactor**: Refatoração de código (sem mudança de comportamento)
- **style**: Formatação, lint, sem lógica (espaços, ponto-e-vírgula, etc)
- **docs**: Atualização de documentação
- **test**: Adição ou atualização de testes
- **chore**: Build, dependências, ferramentas (sem mudança na aplicação)
- **perf**: Melhorias de performance

## Scope

Seção opcional que especifica qual parte do código foi afetada:

- `firebase`: Integração Firebase
- `list`: Lógica de lista de compras
- `items`: Operações com itens
- `categories`: Gerenciamento de categorias
- `ui`: Componentes UI
- `hook`: Custom hooks
- `util`: Funções utilitárias

## Exemplos

### Feature com escopo

```
feat(items): adicionar validação de itens duplicados

Previne adicionar o mesmo item múltiplas vezes na lista.
- Verifica nome normalizado do item
- Mostra feedback visual ao usuário
- Incrementa quantidade se duplicado

Closes #123
```

### Bug fix

```
fix(firebase): corrigir sincronização offline

Resolve issue onde dados adicionados offline não sincronizavam.

- Adiciona retry logic no sync
- Melhora queue de pendências
```

### Refatoração

```
refactor(structure): reorganizar pastas de utils

Mova utils para subpastas por categoria:
- formatting/
- validation/
- data/

Melhora legibilidade e manutenibilidade do código.
```

### Documentação

```
docs: atualizar README com instruções de Firebase
```

## Boas Práticas

✅ **Faça:**
- Descrições no imperativo ("adicionar", "corrigir", "refatorar")
- Primeira linha com até 50 caracteres
- Mensagens descritivas e técnicas
- Referenças a issues: `Closes #123`, `Refs #456`
- Quebras de linha para melhor legibilidade

❌ **Evite:**
- Descrições vagas ("Atualizar code", "Fix stuff")
- Misturar múltiplas funcionalidades/correções em um commit
- Maiúsculas excessivas
- Emojis (use semântica das palavras)

## Versioning Automático

Commits seguindo este padrão permitem:

```
feat: ...       → Versão Minor (X.Y.0)
fix: ...        → Versão Patch (X.0.Z)
BREAKING CHANGE → Versão Major (1.0.0)
```
