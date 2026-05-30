# VapoList — Lista de Compras Colaborativa em Tempo Real

[![CI/CD Pipeline](https://github.com/migg011/vapo_list/actions/workflows/ci.yml/badge.svg)](https://github.com/migg011/vapo_list/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)
[![ESLint](https://img.shields.io/badge/ESLint-9-yellowgreen)](https://eslint.org)
[![Vitest](https://img.shields.io/badge/Vitest-3-9cf)](https://vitest.dev)
[![Tests](https://img.shields.io/badge/testes-1161%20passing-brightgreen)]()

Um aplicativo web progressivo (PWA) de lista de compras colaborativa em tempo real com sincronização instantânea entre dispositivos, suporte offline robusto e leitura automática de nota fiscal eletrônica via QR code.

## Visão Geral

VapoList elimina a necessidade de listas em papel e garante sincronização em tempo real entre múltiplos usuários. Crie uma sala, compartilhe o código com amigos ou familiares, e veja os itens aparecerem instantaneamente em todos os dispositivos — mesmo sem internet.

## Funcionalidades

- **Sincronização Real-time**: Todas as alterações sincronizam instantaneamente via Firestore
- **Salas Colaborativas**: Código de acesso aleatório (ex: `AI3B-7C3Z`) com papéis de Owner e Guest
- **Leitura de NFC-e**: Escaneie o QR code da nota fiscal e importe os produtos automaticamente
- **Parser Heurístico**: Cole qualquer lista de texto (WhatsApp, bloco de notas) e os itens são extraídos automaticamente
- **Offline-First**: Fila offline com IndexedDB, sincronização automática ao reconectar e coordenação multi-abas via BroadcastChannel
- **Resumo Financeiro**: Cálculo automático de gastos com histórico mensal e exportação em PDF
- **Categorização Semântica**: Pipeline semântico com fingerprint determinística, dicionário híbrido e enriquecimento via Gemini em background
- **Dark Mode**: Interface adaptada para uso em ambiente de supermercado
- **PWA**: Instalável em dispositivos como aplicativo nativo

## Stack Técnico

| Tecnologia | Propósito |
|---|---|
| **React 18** | Framework UI |
| **Vite 5 + SWC** | Build tool e dev server |
| **TypeScript 5.8** | Tipagem estática |
| **Tailwind CSS + shadcn/ui** | Estilização e componentes |
| **Firebase Firestore** | Banco de dados em tempo real |
| **Firebase Auth** | Autenticação anônima |
| **Vercel Functions** | Proxy serverless para consulta SEFAZ |
| **React Query 5** | Estado servidor e cache |
| **React Hook Form + Zod** | Validação de formulários |
| **Gemini 2.0 Flash** | Enriquecimento semântico assíncrono |
| **IndexedDB** | Fila offline persistente |
| **PWA Plugin** | Capacidades offline e instalação |

## Pré-requisitos

- Node.js >= 18
- npm 9+ ou equivalente
- Projeto configurado no [Firebase Console](https://console.firebase.google.com)
- CLI da Vercel (para desenvolvimento local com Functions)

## Instalação

### 1. Clonar o repositório

```bash
git clone https://github.com/migg011/vapo_list.git
cd vapo_list
```

### 2. Instalar dependências

```bash
npm install
```

### 3. Configurar variáveis de ambiente

```bash
cp .env.example .env.local
```

Preencha com suas credenciais:

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_GEMINI_API_KEY=        # opcional — enriquecimento semântico
```

## Desenvolvimento

```bash
npm run dev          # Servidor de desenvolvimento (porta 8080)
npm run build        # Build para produção
npm run preview      # Preview da build
npm run lint         # Linting
npm run test         # Executa testes uma vez
npm run test:watch   # Modo watch
```

### Desenvolvimento com Vercel Functions (NFC-e)

Para testar a leitura de QR code localmente é necessário rodar o proxy da SEFAZ:

```bash
vercel dev           # Sobe frontend + Functions juntos
```

## Estrutura do Projeto

```
src/
├── components/          # Componentes React
│   ├── ui/              # Primitivos shadcn/ui
│   ├── AddForm/         # Formulário de adição de itens
│   ├── BatchPreviewModal/   # Preview antes de importar listas
│   ├── NFCeScanner/     # Scanner de QR code de nota fiscal
│   ├── RoomManager/     # Gerenciamento de salas
│   └── ShoppingApp/     # App principal
├── pages/               # Páginas (roteamento)
├── hooks/               # Custom React hooks
│   ├── core/            # Firebase sync, room management
│   ├── items/           # Operações de itens e categorias
│   └── templates/       # Histórico e templates
├── services/
│   ├── nfce/            # Pipeline NFC-e (validação, parser, lookup)
│   └── semantic/        # Motor semântico (fingerprint, dictionary, enrichment)
├── lib/                 # Firebase, utils
├── contexts/            # Contextos React (sessão, toast)
├── types.ts             # Tipos globais
└── constants/           # Constantes da aplicação
api/
└── lookup-nfce.ts       # Vercel Function — proxy SEFAZ com proteção SSRF
```

## NFC-e — Leitura de Nota Fiscal

O VapoList suporta leitura de QR code de notas fiscais eletrônicas (NFC-e) emitidas por qualquer estado brasileiro que disponibilize consulta pública.

**Fluxo:**
1. Usuário escaneia o QR code da nota com a câmera
2. URL da SEFAZ é validada (HTTPS, domínio oficial, chave de 44 dígitos)
3. Vercel Function faz o fetch do HTML como proxy (contorno de CORS)
4. Parser heurístico extrai produtos, quantidades e preços
5. Itens aparecem no `BatchPreviewModal` para revisão antes de importar

**Estados suportados:** todos que retornam produtos via consulta pública (AM, SP, RJ, MG, RS e outros).

## Motor Semântico

O pipeline semântico categoriza itens automaticamente sem depender de IA no fluxo crítico:

- **Fingerprint determinística**: `v1__marca__produto__variante__volume`
- **Dicionário L1/L2**: cache in-memory + Firestore
- **Escalação por ocorrências**: ≥3 registra no dicionário, ≥5 enfileira para enriquecimento
- **Gemini em background**: enriquece semanticamente sem bloquear a UX, com circuit breaker e fallback local

## Configuração do Firebase

```bash
firebase deploy --only firestore:rules
```

As regras de segurança validam tipos, autenticação e isolamento por sala.

## Deploy

### Vercel (recomendado)

1. Conecte o repositório à [Vercel](https://vercel.com)
2. Configure as variáveis de ambiente no painel
3. Deploy automático a cada push para `main`

A Vercel Function em `api/lookup-nfce.ts` é detectada automaticamente.

## Padrões de Código

### Commit Convention

```
<type>(<scope>): <description>
```

**Tipos:** `feat`, `fix`, `refactor`, `style`, `docs`, `test`, `chore`

**Exemplo:**
```
feat(nfce): adicionar suporte a QR codes com HTTP legado da SEFAZ-AM
```

## Testes

1161 testes distribuídos em 41 arquivos cobrindo parser, semântico, offline, financeiro, NFC-e e categorização.

```bash
npx vitest run              # Todos os testes
npx vitest run --reporter=verbose   # Com detalhes
```

## Troubleshooting

**Firebase não inicializa:** verifique se `.env.local` contém todas as variáveis.

**NFC-e retorna erro de conexão:** rode `vercel dev` em vez de `npm run dev` para ativar as Functions localmente.

**Firestore rules rejection:** verifique o Console (F12) e o arquivo `firestore.rules`.

## Licença

MIT
