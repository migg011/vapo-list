# Documentação — mapa e ordem de leitura

> **Ponto de partida:** `docs/AGENTS.md`. Ele diz onde está cada verdade, em que
> ordem ler e qual é a sprint atual. Este arquivo é só o **índice** do acervo.
>
> O contrato normativo do código continua sendo o `AGENTS.md` da **raiz** (local,
> fora do versionamento). Se os dois divergirem, a raiz vence.

---

## 1. O que está vigente

| Assunto | Arquivo |
|---|---|
| Porta de entrada dos agentes (fluxo, lições, sprint atual) | `docs/AGENTS.md` |
| Arquitetura vigente do sistema | `docs/architecture/OPERATIONAL_ARCHITECTURE.md` |
| Glossário de renomeações e nomenclatura | `docs/GLOSSARIO.md` |
| Fluxo de branches, deploy e ordem de schema | `docs/processo/FLUXO-DE-BRANCHES.md` |
| Integração contínua (pipeline, segredos, deploy) | `docs/processo/INTEGRACAO-CONTINUA.md` |
| Convenção de commits | `docs/processo/CONVENCAO-DE-COMMITS.md` |
| Testes de regressão e cenários protegidos | `docs/processo/TESTES-DE-REGRESSAO.md` |
| Produto: visão, descoberta, backlog, sprints e contratos | `docs/produto/previsao-de-compra/` |
| Produto: índice dos épicos e contratos por sprint | `docs/produto/previsao-de-compra/Epicos/INDICE.md` |

> `docs/architecture/OPERATIONAL_ARCHITECTURE.md` fica nesse caminho de propósito:
> ele é citado pelo contrato da raiz e pelo `README.md`. É a única pasta em inglês
> que sobrou — renomeá-la mexeria em referência normativa, não em organização.

## 2. O que é histórico (`docs/arquivo/`)

Tudo em `docs/arquivo/` descreve o projeto **antes** da reforma PT-BR (fases 0–15)
ou registra uma rodada já encerrada. Nenhum desses documentos deve orientar código
novo; eles existem como memória de decisão e auditoria.

| Pasta | Conteúdo |
|---|---|
| `arquivo/architecture*.md`, `arquivo/architecture-*.md` | arquiteturas antigas (visão geral, detalhada, índice, parser) |
| `arquivo/auditorias/` | checklist, resumo e exploits validados da auditoria NFC-e |
| `arquivo/fluxos/` | diagramas de fluxo antigos |
| `arquivo/integracao/` | guia de integração antigo |
| `arquivo/refatoracoes/` | refatoração do fechamento do mês |
| `arquivo/seguranca/` | auditoria de segurança da NFC-e |
| `arquivo/analise-da-reforma.md` | análise das fases 0–9 da reforma |
| `arquivo/guia-rapido.md` | antigo quick reference de arquitetura |

Cada um carrega o aviso **LEGADO** no topo, apontando para a referência vigente.

## 3. Estrutura

```
docs/
├── AGENTS.md                     porta de entrada (versionado)
├── LEIA-ME.md                    este índice
├── GLOSSARIO.md                  nomenclatura
├── architecture/
│   └── OPERATIONAL_ARCHITECTURE.md   arquitetura vigente
├── processo/                     como se trabalha no repositório
│   ├── FLUXO-DE-BRANCHES.md
│   ├── INTEGRACAO-CONTINUA.md
│   ├── CONVENCAO-DE-COMMITS.md
│   └── TESTES-DE-REGRESSAO.md
├── produto/
│   └── previsao-de-compra/       visão, backlog, contratos e épicos
└── arquivo/                      histórico — não orienta código novo
```

## 4. Regras de manutenção

- Documento novo entra em `processo/`, `produto/` ou `architecture/` — nunca solto
  na raiz de `docs/`.
- Documento que perdeu validade **não é apagado**: ganha o aviso **LEGADO** no topo
  e vai para `docs/arquivo/`.
- Mudou o caminho de um documento vigente? Atualize `docs/AGENTS.md` §5 **e** o
  `README.md` na mesma rodada.
- Contrato de sprint concluída é memória de decisão: não reescreva, não apague.
