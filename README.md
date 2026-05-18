# VapoList - Real-time Collaborative Shopping List

[![CI/CD Pipeline](https://github.com/seu-usuario/VapoList/actions/workflows/ci.yml/badge.svg)](https://github.com/seu-usuario/VapoList/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)
[![ESLint](https://img.shields.io/badge/ESLint-9.32-yellowgreen)](https://eslint.org)
[![Vitest](https://img.shields.io/badge/Vitest-3.2-9cf)](https://vitest.dev)

Um aplicativo web progressivo (PWA) de lista de compras colaborativa em tempo real com sincronização instantânea entre dispositivos e suporte offline.

## Visão Geral

VapoList elimina a necessidade de listas em papel e garante sincronização em tempo real entre múltiplos usuários. Crie uma sala, compartilhe o código com amigos ou familiares, e veja os itens aparecerem instantaneamente em todos os dispositivos.

## Funcionalidades

- **Sincronização Real-time**: Todas as alterações sincronizam instantaneamente via Firestore
- **Salas Privadas**: Código de acesso aleatório (ex: `AI3B-7C3Z`) para criar salas sem autenticação complexa
- **Dark Mode**: Interface adaptável com suporte a tema escuro
- **Resumo Financeiro**: Cálculo automático de gastos e histórico de compras
- **Offline-First**: Funcionamento offline com sincronização automática ao reconectar
- **PWA**: Instalável em dispositivos como aplicativo nativo

## Stack Técnico

| Tecnologia                | Propósito                    |
| ------------------------- | ---------------------------- |
| **React 18**              | Framework UI                 |
| **Vite**                  | Build tool e dev server      |
| **TypeScript**            | Tipagem estática             |
| **Tailwind CSS**          | Estilização utility-first    |
| **Firebase Firestore**    | Banco de dados em tempo real |
| **React Router**          | Roteamento                   |
| **React Hook Form + Zod** | Validação de formulários     |
| **PWA Plugin**            | Capacidades offline          |

## Pré-requisitos

- Node.js >= 18
- npm 9+ ou equivalente
- Projeto configurado no [Firebase Console](https://console.firebase.google.com)

## Instalação

### 1. Clonar o repositório

```bash
git clone https://github.com/seu-usuario/VapoList.git
cd VapoList
```

### 2. Instalar dependências

```bash
npm install
```

### 3. Configurar Firebase

1. Acesse [Firebase Console](https://console.firebase.google.com)
2. Crie um novo projeto ou use um existente
3. Ative o Firestore Database em modo teste
4. Copie as credenciais do projeto

### 4. Configurar variáveis de ambiente

Crie um arquivo `.env.local` na raiz do projeto:

```bash
cp .env.example .env.local
```

Preencha com suas credenciais do Firebase:

```env
VITE_FIREBASE_API_KEY=sua_api_key
VITE_FIREBASE_AUTH_DOMAIN=seu_projeto.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=seu_projeto_id
VITE_FIREBASE_STORAGE_BUCKET=seu_projeto.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=seu_messaging_id
VITE_FIREBASE_APP_ID=seu_app_id
```

## Desenvolvimento

### Iniciar servidor de desenvolvimento

```bash
npm run dev
```

Acesse em http://localhost:8080

### Build para produção

```bash
npm run build
```

Artefatos compilados serão gerados em `dist/`

### Preview da build de produção

```bash
npm run preview
```

### Linting

```bash
npm run lint
```

### Testes

```bash
npm run test          # Executa testes uma vez
npm run test:watch   # Modo watch
```

## Estrutura do Projeto

```
src/
├── components/          # Componentes React reutilizáveis
│   ├── ui/             # Componentes primitivos (shadcn/ui)
│   └── features/       # Componentes com lógica de negócio
├── pages/              # Componentes de página (roteamento)
├── hooks/              # Custom React hooks
├── services/           # Lógica de negócio e integrações
├── lib/                # Utilitários e configurações
│   ├── firebase.ts     # Configuração Firebase
│   └── authProvider.tsx # Provider de autenticação
├── utils/              # Funções utilitárias
├── types.ts            # Definições TypeScript globais
├── constants/          # Constantes da aplicação
└── styles/             # Estilos globais
```

## Configuração do Firebase

### Firestore Rules

O projeto inclui regras de segurança em `firestore.rules`. Para atualizar no Firebase:

```bash
firebase deploy --only firestore:rules
```

**Regras atuais permitem**:

- Leitura/escrita em salas públicas com código de acesso
- Dados isolados por sala (sem acesso cross-room)

## Deploy

### Deploy na Vercel

1. Conecte seu repositório GitHub à [Vercel](https://vercel.com)
2. Configure variáveis de ambiente no painel Vercel
3. Deploy automático em cada push para `main`

**Arquivo de configuração**: `vercel.json`

### Deploy em outro host

1. Execute `npm run build`
2. Hospede a pasta `dist/` em seu servidor

Exemplo com Firebase Hosting:

```bash
npm install -g firebase-tools
firebase init hosting
firebase deploy
```

## Padrões de Código

### Commit Message Convention

```
<type>(<scope>): <description>

<body>
```

**Tipos**:

- `feat`: Nova funcionalidade
- `fix`: Correção de bug
- `refactor`: Mudança de código sem alterar comportamento
- `style`: Formatação, sem mudança lógica
- `docs`: Documentação
- `test`: Testes
- `chore`: Build, dependências

**Exemplo**:

```
feat(shopping-list): adicionar validação de itens duplicados

- Previne adicionar o mesmo item múltiplas vezes
- Mostra mensagem de erro ao usuário
- Closes #123
```

## Troubleshooting

### Firebase não inicializa

Verifique se `.env.local` contém todas as variáveis necessárias:

```bash
grep VITE_FIREBASE .env.local
```

### Build falha com erros de tipo

Execute `npm run lint` para identificar problemas de TypeScript:

```bash
npm run lint -- --fix
```

### Firestore rules rejection

Verifique os logs do browser (F12 > Console) e `firestore.rules` para permissões corretas.

## Contribuindo

1. Crie uma branch para sua feature: `git checkout -b feat/descricao`
2. Faça commits seguindo a convention acima
3. Abra um Pull Request

## Licença

MIT

## Contato

Para dúvidas ou sugestões, abra uma [issue](https://github.com/seu-usuario/VapoList/issues)..
