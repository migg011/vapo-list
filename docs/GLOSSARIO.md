# Glossário da Reforma

> **Fonte única de nomenclatura** durante a reforma de Clean Code (ver `AGENTS.md`).
> Todo identificador novo nasce seguindo este critério. Mudança de nome aqui exige
> decisão registrada; o mantenedor tem **veto** durante as fases.

---

## 1. Critério

1. **Idioma:** PT-BR nativo, **camelCase sem acento e sem `ç`** em identificadores
   (`precoTotal`, nunca `preçoTotal`).
2. **PascalCase** para componentes, páginas, interfaces, types, enums e classes de erro.
3. **MAIÚSCULAS** para constantes de módulo (`BANDEIRAS_DE_FUNCAO`, `CATEGORIAS_PADRAO`).
4. **`use` + camelCase** para hooks customizados (`useSincronizacaoFirebase`).
5. **Substantivo** nomeia coisas; **verbo** nomeia ações (`calcularTotalNota()`).
6. Termo em inglês só entra se estiver na **lista fechada** do §2 — fora dela, é
   traduzido ou o caso é registrado como decisão.

## 2. Lista fechada de termos que permanecem em inglês

Extensão desta lista só por decisão registrada durante a revisão da fase.

| Termo | Motivo |
|---|---|
| `Firebase, Firestore, Gemini, Vercel, React, Vite, Tailwind, Node, npm` | nomes próprios de ferramenta |
| `QR, NFC-e, ID, URL, JSON, API, HTTP, HTML, CSS` | siglas/tecnologia universais |
| `token, cache, hook, snapshot, batch, mock, fingerprint, ean, uid` | termos consagrados no domínio/detalhamento técnico |
| `dark mode, build, dev/prod` | convenção universal de UI/entrega |

## 3. Contratos que **nunca** mudam de nome

- **Env vars:** `VITE_FIREBASE_*`, `GEMINI_API_KEY`, `VITE_GEMINI_ENABLED`
  (e quaisquer `VITE_*` novas).
- **Pacotes npm** e seus IDs de import.
- **Doc ID de histórico:** `YYYY-MM`.
- Chave de sala: `^[A-Z0-9-]{4,16}$`.

## 4. Decisões de nomenclatura já tomadas

| Tema | Nome (PT-BR) | Nome antigo (EN) |
|---|---|---|
| Coleção de itens da sala | `itens` | `items` |
| Coleção de mapeamentos | `mapeamentosProduto` | `product_mappings` |
| Dicionário base (listaBase) | `dicionarioProdutos` | `listaBase` |
| Status do item | `pendente \| comprado \| ignorado` | `pending \| bought \| ignored` |
| Origem semântica | `heuristica \| ia \| reserva \| manual` | `heuristic \| ia \| reserve \| manual` |
| Resultado de escrita | `tipo: 'direto' \| 'naFila'` | `direct \| queued` |
| Resultado de adição | `tipo: 'adicionado' \| 'mesclado'` | `added \| merged` |
| Ponto único de escrita | `escreverNoFirestore({ caminho, operacao, dados, prioridade })` | `writeThrough(path, op, data, opts)` |
| Fonte da verdade monetária | `precoTotal` | `totalPrice` |
| Fonte única de categorias | `CATEGORIAS_PADRAO` | `DEFAULT_CATEGORIES` |

> **Migração:** campos/valores do Firestore mudam junto com o código, mas só na
> **fase 14** (backup + script + janela de 2 semanas nas rules).

## 5. Mapa por domínio (fases 2–11)

Cada fase de renomeio **registra aqui** o que mudou, para manter o histórico vivo.
O mapa completo old→new é gerado por domínio na própria fase (grep + codemod), não
é responsabilidade deste documento.

| Fase | Domínio | Status |
|---|---|---|
| 2 | financeiro | ⬜ pendente |
| 3 | categorização | ⬜ pendente |
| 4 | semântico | ⬜ pendente |
| 5 | nfce | ⬜ pendente |
| 6 | foraLinha | ⬜ pendente |
| 7 | ean / análises | ⬜ pendente |
| 8 | biblioteca / contextos | ⬜ pendente |
| 9 | ganchos | ⬜ pendente |
| 10 | componentes | ⬜ pendente |
| 11 | páginas / app | ⬜ pendente |

## 6. Como propor um nome novo

1. PT-BR, sem acento, segue o padrão do §1.
2. Confira a lista fechada (§2) — se o termo for inglês e não estiver nela, traduza.
3. Nome de arquivo/serviço: `camelCase` PT-BR; componente/pasta: `PascalCase`.
4. Em caso de dúvida, abra discussão antes de codar (veto do mantenedor vale).
