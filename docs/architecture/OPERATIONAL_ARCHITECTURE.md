# Arquitetura operacional — VapoList

> **Referência vigente.** Este documento descreve a arquitetura **atual**,
> depois da reforma do código em português (fases 0 a 15 do `AGENTS.md`).
> Os demais documentos em `docs/` são **legados** e descrevem a estrutura
> antiga.
>
> Para o mapa de nomenclatura, veja [`docs/GLOSSARIO.md`](../GLOSSARIO.md).

---

## 1. O mapa do domínio

O código é dividido em camadas, e a direção das dependências nunca se inverte:

```
componentes/  ──►  ganchos/  ──►  servicos/  ──►  biblioteca/ + utilitarios/
     │                  │              │
     └──────────────────┴──────────────┴──►  servicos/persistencia/  (o Firestore)
```

| Pasta | Responsabilidade |
|---|---|
| `servicos/financeiro/` | invariantes do dinheiro, patches causais, guarda semântica, reconciliação |
| `servicos/semantico/` | fingerprint, dicionário L1/L2, normalização, enriquecimento, métricas |
| `servicos/nfce/` | consulta à SEFAZ, parser do HTML da nota, registro de duplicatas |
| `servicos/foraLinha/` | fila no IndexedDB, reprodução, reconciliação LWW, difusão entre abas |
| `servicos/categorizacao/` | categorias padrão, preferências do usuário, chave de categoria |
| `servicos/ean/` | extração e busca de EAN, sanitização do nome do produto |
| `servicos/analises/` | cálculos derivados, relatório e exportação em PDF |
| `servicos/persistencia/` | **a única** fronteira com o Firestore |
| `servicos/erros/` | as exceções estruturadas do domínio |
| `servicos/salas/` | limpeza em cascata ao excluir uma sala |

**Três invariantes estruturais** (todas impostas por regra, não por
convenção):

1. **Componente não importa o SDK do Firestore** — o ESLint bloqueia
   (`no-restricted-imports`). O componente fala com hooks; o hook, com o
   domínio.
2. **Regra de negócio não mora em componente nem em hook de interface** — o
   hook orquestra, o serviço decide.
3. **Só `servicos/persistencia/` conhece o schema do Firestore** — e a
   tradução acontece ali, nos dois sentidos.

---

## 2. A fronteira de persistência

```
servicos/persistencia/
├── esquema.ts      o schema em português (campos, coleções, valores de enum)
├── traducao.ts     a tradução nos dois sentidos + as estruturas aninhadas
├── firestore.ts    reexporta o SDK e troca setDoc/updateDoc/writeBatch
├── leitura.ts      dadosDoDocumento / dadosDosDocumentos
├── caminhos.ts     os caminhos e as coleções
└── documentosItem.ts  a tradução do item
```

O **schema** está em um arquivo só, importado tanto pelo app quanto pelo
script de migração (`scripts/migracao/migrar.mjs`) — o Node 26 importa o
`.ts` direto, então não existe cópia para divergir.

Durante a janela de migração o app **grava o nome novo e lê os dois**: o nome
novo tem prioridade, o antigo é o plano B. A descrição das estruturas
aninhadas (os itens congelados do histórico, os totais por categoria) é
compartilhada pelo mesmo motivo — quando o app e o script divergiram, o
histórico quebrava depois da migração.

| Domínio | Persistido (novo) | Persistido (antigo) |
|---|---|---|
| item | `nome`, `quantidade`, `preco`, `precoTotal`, `status: 'pendente'` | `name`, `qty`, `price`, `totalPrice`, `status: 'pending'` |
| sala | `idDoDono`, `categoriasPersonalizadas` | `ownerId`, `customCategories` |
| participante | `nome`, `entrouEm` | `name`, `joinedAt` |
| histórico | `nomeDoMes`, `gastoTotal`, `itens`, `totaisPorCategoria` | `monthName`, `totalSpent`, `items`, `categoryTotals` |
| mapeamento | `nomeDeExibicao`, `idDaCategoria` | `displayName`, `categoryId` |
| dicionário | `nomeCanonico`, `origem`, `revisado` | `canonicalName`, `source`, `reviewed` |

---

## 3. O pipeline financeiro

A fonte da verdade do dinheiro é `precoTotal` (o total), nunca o preço
unitário sozinho.

```
entrada (texto) ──► extração de segmentos ──► invariantes ──► preço e total
                                        │
                        heurística de quantidade ──► patches causais
```

- **`servicos/financeiro/invariantes.ts`** decide entre preço unitário e
  total, e marca o que foi inferido (`SINGLE_PRICE_TREATED_AS_TOTAL`).
- **`servicos/financeiro/guardaSemantica.ts`** é a barreira: o pipeline
  semântico **não** pode mexer em `quantidade`, `preco` nem `precoTotal`. Se
  o valor financeiro já está resolvido, a mutação é recusada com o motivo.
- **`servicos/financeiro/patchCausal.ts`** descreve a mudança como um patch
  (com a versão de autoridade), e o **`reconciliador`** decide o vencedor
  quando duas abas escrevem ao mesmo tempo.

A hierarquia de autoridade é monotônica: `versaoDeAutoridade` só avança.

---

## 4. O pipeline semântico

```
nome bruto ──► fingerprint determinístico ──► dicionário
                                                   │
                              L1 (memória) ◄──────┤
                              L2 (Firestore) ◄────┘
```

- O **fingerprint** é determinístico (o mesmo nome dá o mesmo hash) e estável
  à mudança de volume ("5 kg" e "5kg" caem no mesmo fingerprint).
- O **dicionário** tem duas camadas: L1 em memória (com expurgo por
  pressão) e L2 no Firestore.
- A **origem** da entrada é `heuristica`, `ia`, `reserva` ou `manual`; a
  revisão manual nunca é sobrescrita.
- O **enriquecimento** é gravado pelo `gravacaoDeRetorno.ts`, que só escreve
  os campos semânticos permitidos — a guarda é a rede de segurança.

> A integração com a IA (Gemini) foi removida na fase 4. O que sobrou é o
> pipeline local: fingerprint → dicionário L1/L2 → gravação no item.

---

## 5. A pipeline da NFC-e

```
QR code ──► app ──► api/lookup-nfce (Vercel) ──► SEFAZ ──► HTML
                                                            │
                              parser tolerante a falha ◄─────┘
                                    │
                     itens ──► reconciliação com a lista
```

- A **URL é validada** antes de qualquer chamada: só HTTPS, só host da
  SEFAZ, sem IP privado nem localhost (proteção contra SSRF).
- O **parser** é tolerante: uma linha malformada é pulada e **registrada**
  (a degradação fica visível), as demais linhas continuam.
- A **duplicata** é detectada pelo registro local (a chave de acesso da
  nota), antes de qualquer escrita.
- A reconciliação com a lista é *last-write-wins* com versão de autoridade.

---

## 6. A fila offline

```
escrita ──► fila (IndexedDB) ──► agendador (3s) ──► Firestore
                │                       │
                └──► difusão (BroadcastChannel) entre abas
```

- **A fila é o caminho crítico**: toda escrita passa por
  `servicos/foraLinha/escritaNoFirestore.ts`, que enfileira em vez de
  perder a escrita quando a rede falha. O resultado distingue
  `direto` (gravou) de `naFila` (vai gravar) — enfileirar **não é erro**.
- **A reprodução** é um agendador que drena a fila; uma falha no ciclo não
  derruba o agendador (é uma degradação registrada).
- **A reconciliação** é LWW: a versão de autoridade mais nova vence, e o
  perdedor é reprocessado.
- **A difusão** entre abas avisa as outras abas de uma escrita já resolvida,
  para elas não repetirem o trabalho.

---

## 7. O modelo de falha

Três naturezas, três tratamentos (§6 do `AGENTS.md`):

| Natureza | Exemplo | Tratamento |
|---|---|---|
| **Falha** | rede, parse, SEFAZ, permissão, validação | exceção estruturada de `servicos/erros/`, com mensagem em português |
| **Degradação** | cache indisponível, flash não suportado, cota do armazenamento | registro em `utilitarios/registroDeDegradacao.ts` (com `chave` para não inundar o console em laço) |
| **Status de fluxo** | enfileirou vs. gravou; adicionou vs. mesclou | união discriminada (`kind: 'direct' \| 'queued'`) |

Nenhum `catch` vazio, nenhum `return null` que mascare uma falha. A
fronteira (ErrorBoundary + contexto de avisos) converte a exceção em aviso
em português — o erro cru nunca chega ao usuário.

---

## 8. Bandeiras de funcionalidade

| Registro | Bandeiras |
|---|---|
| `servicos/semantico/bandeirasDeFuncionalidade.ts` | `HABILITAR_PIPELINE_SEMANTICO`, `HABILITAR_DICIONARIO_NO_FIRESTORE`, `HABILITAR_CONFIANCA_ESCALONADA` |
| `servicos/foraLinha/bandeirasDeFuncionalidade.ts` | `HABILITAR_FILA_OFFLINE`, `HABILITAR_RECONCILIACAO_LWW`, `HABILITAR_DIFUSAO_ENTRE_ABAS`, `HABILITAR_METRICAS_DE_ESCRITA`, `HABILITAR_SALUDO_OFFLINE`, `HABILITAR_COORDENACAO_ENTRE_ABAS` |

São dois registros de propósito: domínios distintos, com funções distintas
(`funcionalidadeEstaAtiva` × `funcionalidadeOfflineEstaAtiva`).

---

## 9. A estratégia de teste

| O que | Onde |
|---|---|
| Suíte do domínio | `src/**/__tests__/` — 65 arquivos, 1.151 testes |
| Regras do Firestore | `servicos/persistencia/__tests__/regrasDaJanela.test.ts` — roda no emulator |
| Migração do schema | `servicos/persistencia/__tests__/traducao.test.ts` |

Nada depende de rede: o SDK do Firebase, o `fetch` e o IndexedDB são
simulados. As invariantes cobertas são a fila offline, a reconciliação LWW,
a guarda financeira, a proteção da SEFAZ e o fingerprint.

O teste das **rules** fica fora da suíte padrão (ele exige o Firestore
emulator, que precisa de Java 21+) e entra sozinho quando
`FIRESTORE_EMULATOR_HOST` está definido:

```bash
npm run validar:regras
```

---

## 10. A ordem de deploy da migração

A troca do schema é feita em etapas, e a ordem importa:

1. **As rules** que aceitam os dois esquemas entram primeiro — sem elas, o
   app seria rejeitado ao gravar o nome novo.
2. **O app** passa a gravar o nome novo (e continua lendo os dois).
3. **O script** renomeia os dados já existentes (com o backup antes).
4. **Depois de 2 semanas**, as coleções e o esquema antigo saem das rules.

Trocar as coleções antes quebraria as versões antigas do PWA, ainda em cache
no aparelho do usuário: elas leriam a coleção antiga e veriam a lista vazia.
