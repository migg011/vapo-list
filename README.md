# VapoList — lista de compras colaborativa em tempo real

Lista de compras compartilhada entre dispositivos, **offline-first**, com
leitura de nota fiscal (NFC-e) e categorização semântica local.

> O código inteiro está em **português** (identificadores, pastas, mensagens e
> comentários). O mapa de nomenclatura é [`docs/GLOSSARIO.md`](docs/GLOSSARIO.md)
> e a referência de arquitetura é
> [`docs/architecture/OPERATIONAL_ARCHITECTURE.md`](docs/architecture/OPERATIONAL_ARCHITECTURE.md).

---

## O que o app faz

- **Sala por código** (`AI3B-7C3Z`): o dono cria, os outros entram pelo código.
- **Três entradas**: texto livre (parser heurístico), QR code de NFC-e ou
  leitura por voz.
- **Offline-first**: cada escrita vai para uma fila no IndexedDB e é
  reproduzida quando a conexão volta — com reconciliação *last-write-wins*.
- **Categorização semântica local**: fingerprint determinístico do nome →
  dicionário em memória (L1) → Firestore (L2) → categoria e nome de
  exibição canônicos.
- **Fechamento de mês**: o mês vira um snapshot imutável em
  `salas/{sala}/historico/{YYYY-MM}`, com relatório e exportação em PDF.

---

## Stack

| Camada | Escolha |
|---|---|
| Interface | React 18 · TypeScript 5.8 (strict) · Vite 5 · Tailwind · shadcn/ui |
| Banco | Firebase Firestore · Auth anônimo · App Check |
| Offline | IndexedDB (fila persistente) · BroadcastChannel (multi-aba) |
| Servidor | Vercel Functions (`api/`) para a consulta da NFC-e (SEFAZ) |
| Testes | Vitest · Testing Library · fake-indexeddb · `@firebase/rules-unit-testing` |

---

## Rodando

```bash
npm install
cp .env.example .env.local   # preencha as chaves do Firebase
npm run dev                   # http://localhost:8080
```

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento (gera a versão no build) |
| `npm run build` | build de produção |
| `npm run test` | suíte completa de testes unitários e de integração |
| `npm run test:watch` | suíte em modo watch |
| `npm run test:fluxos` | Chrome com perfil temporário, Auth e Firestore locais; exige Chrome e Java 21+ |
| `npm run lint` | ESLint (sem `any`, com a regra de imports restritos) |
| `npm run typecheck` | `tsc` no modo estrito |
| `npm run validar:regras` | sobe o Firestore emulator e testa as rules (exige Java 21+) |
| `npm run migrar:simular` | mostra o que a migração de schema faria (não grava) |
| `npm run migrar:backup` | escreve o backup do que mudou |
| `npm run migrar` | **grava** a migração de schema (veja antes) |

### Testes dos fluxos

Os testes de fluxo sobem o app em `127.0.0.1:8081` e os emuladores em
`8080`/`9099`, usando apenas o projeto fictício `demo-vapolist`. Feche o
servidor dev da porta 8080 antes de executar. A configuração do teste
substitui as variáveis do Firebase; não usa o perfil pessoal do Chrome nem
o banco de produção. `JAVA_HOME` deve apontar para um Java 21 ou superior.
As capturas e traces de falha ficam em `test-results/` (fora do git).
Os cenários e pré-condições estão em [Testes de regressão](docs/processo/TESTES-DE-REGRESSAO.md).

Criar e entrar em salas exigem autenticação concluída e confirmação do
servidor. Reentrar preserva o participante existente. Para salvar um mês,
a sala precisa estar carregada, a conexão ativa, o período ser válido e
não futuro, haver itens considerados e não haver pendentes. Um mês já
registrado exige confirmação de sobrescrita; limpar a lista é uma decisão
separada, depois da confirmação do salvamento.

O App Check do Firestore deve ser exigido no console do Firebase, conforme
a [documentação oficial](https://firebase.google.com/docs/app-check/enable-enforcement).
As regras verificam autenticação e acesso à sala; `request.appcheck` não
existe na linguagem de regras do Firestore.

### Vercel (dev com a API da NFC-e)

```bash
vercel dev
```

---

## Arquitetura

```
src/
├── main.tsx / App.tsx / tipos.ts     # bootstrap e tipos globais
├── componentes/                      # um componente = uma pasta
├── paginas/                          # rotas
├── ganchos/                          # hooks (nucleo, itens, modelos, calculados, ui)
├── servicos/                         # o domínio puro
│   ├── analises/  categorizacao/  ean/  erros/  financeiro/
│   ├── foraLinha/  nfce/  persistencia/  salas/  semantico/
├── biblioteca/                       # init do Firebase, auth, parser
├── contextos/                        # avisos, integridade de sessão
├── constantes/  estilos/  utilitarios/
└── test/                             # configuração da suíte
```

Três regras que sustentam o desenho:

1. **Componente nunca toca o Firebase.** Acessa dados por hooks, e os hooks
   pelo domínio. A regra é do ESLint (`no-restricted-imports`), não da
   boa vontade.
2. **Regra de negócio vive em `servicos/`**, nunca em componente nem em hook
   de interface. O hook orquestra; o serviço decide.
3. **Só `servicos/persistencia/` conhece o schema do Firestore.** A fronteira
   traduz o documento para o domínio e vice-versa — é o único lugar que sabe
   como um campo se chama no banco.

### A fronteira de persistência

O schema do Firestore está em português (`nome`, `quantidade`, `precoTotal`,
`status: 'pendente'`) e é declarado em um único lugar:
[`servicos/persistencia/esquema.ts`](src/servicos/persistencia/esquema.ts).
O app **grava o nome novo e lê os dois** (o novo tem prioridade), o que
permite migrar os dados sem janela de indisponibilidade. O script de
migração importa o mesmo arquivo — não existe cópia para divergir.

### Falhas

Falha de verdade (rede, parse, SEFAZ, permissão, validação) vira **exceção
estruturada** em `servicos/erros/`. Degradação (a operação continua, mas um
recurso opcional falhou) vira **registro** em `utilitarios/registroDeDegradacao.ts`.
Status de fluxo (enfileirou vs. gravou, adicionou vs. mesclou) continua
**união discriminada** — enfileirar não é erro.

Nenhum `catch` vazio e nenhum `return null` que mascare uma falha.

---

## A NFC-e

A leitura do QR code passa pela Vercel Function `api/lookup-nfce`, que valida
a URL (só HTTPS, host da SEFAZ, sem IP privado) antes de consultar a SEFAZ.
O parser do HTML da nota é **tolerante a falha**: uma linha malformada é
pulada e registrada, as demais linhas continuam.

---

## Testes

```bash
npm run test          # 71 arquivos, 1.211 testes
npm run validar:regras # 11 testes de rule no Firestore emulator
```

A suíte cobre as invariantes do domínio: fila offline, reconciliação
*last-write-wins*, guarda financeira, proteção da SEFAZ (SSRF) e o
fingerprint semântico. Nada depende de rede — Firebase, `fetch` e IndexedDB
são simulados.

O teste das rules fica **fora** da suíte padrão (ele exige o emulator) e
entra sozinho quando `FIRESTORE_EMULATOR_HOST` está definido.

---

## Conventions

- **Commits** no padrão Conventional Commits, com *scope* em português:
  `refator(servicos): …`, `fix(erros): …`, `test(regras): …`.
- **Identificadores em português**, sem acentos nem cedilha — inclusive nos
  nomes de arquivo. A lista de termos que permanecem em inglês está no
  [glossário](docs/GLOSSARIO.md).
- **Comentários explicam o porquê**, nunca o quê.

O contrato completo do projeto está no `AGENTS.md` (arquivo local, não
versionado).

---

## Migração de schema (fase 14)

A troca dos nomes dos campos no Firestore é feita em etapas, nesta ordem:

1. **As rules** que aceitam os dois esquemas entram primeiro.
2. **O app** passa a gravar o nome novo (e continua lendo os dois).
3. **O script** renomeia os dados já existentes:
   ```bash
   npm run migrar:simular   # mostra o que faria
   npm run migrar:backup    # escreve o backup do que mudou
   npm run migrar           # grava de verdade
   ```
   **Faça o backup do banco antes** (`gcloud firestore export`).
4. **Depois de 2 semanas**, as coleções e o esquema antigo saem das rules.

O script usa o Admin SDK (que ignora as rules) e precisa das credenciais do
ambiente: `GOOGLE_APPLICATION_CREDENTIALS` ou a credencial padrão do `gcloud`.

---

## Licença

Projeto pessoal. Todos os direitos reservados.
