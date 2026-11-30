# Contrato — Sprint E0-2: Metadados da nota no Firestore

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_1_US-01_CNPJ-UF.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Hoje os metadados da nota (`storeName`, `purchaseDate`, `totalValue`, `itemCount`) ficam
apenas no `localStorage` (`nfce/registro.ts`). Isso impede:
- Sincronização entre dispositivos
- Base de preços por loja (E3)
- Aba de metadados na UI (E1)

Esta sprint grava os metadados no histórico do mês (`historico/{YYYY-MM}/notasFiscais[]`)
usando o schema que já existe em `servicos/persistencia/esquema.ts` (`CAMPOS_DA_NOTA_FISCAL`).

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-02 | Gravar `notasFiscais[]` no registro do mês com: `chaveDeAcesso`, `nomeDaLoja`, `dataDeEmissao` (YYYY-MM-DD), `cnpj`, `uf`, `total`, `quantidadeDeItens`, `listaUtilizada`, `correspondencias` |
| US-02b | Ler do Firestore com fallback para schema antigo (janela §14) |
| US-02c | `atualizarMetadadosDaNfce` (já existe em `nfce/registro.ts`) passa a gravar no Firestore |

**Fora de escopo:** UI da aba de metadados (E1/US-06), cache do localStorage (US-03).

> **Divergência de nomes registrada (30/11/2026):** o contrato original usava
> `storeName`/`purchaseDate`/`totalValue`/`itemCount`. A implementação usa os nomes
> persistidos em PT-BR do schema da fase 14 — `nomeDaLoja`/`dataDeEmissao`/`total`/
> `quantidadeDeItens` — porque `esquema.ts` já é a fonte única do schema e o adaptador
> traduz na fronteira. Os nomes do contrato não são contrato de dados; o schema é.

---

## 3. Modelo de dados

Schema já definido em `servicos/persistencia/esquema.ts`:

```ts
export const CAMPOS_DA_NOTA_FISCAL: MapeamentoDeCampos = {
  chaveDeAcesso: "chaveDeAcesso",
  nomeDaLoja: "nomeDaLoja",             // lido do HTML da SEFAZ (opcional)
  dataDeEmissao: "dataDeEmissao",       // "YYYY-MM-DD" (lido do HTML; opcional)
  cnpj: "cnpj",                         // 14 posições, aceita CNPJ alfanumérico
  uf: "uf",                             // sigla: "SP", "RJ", ...
  total: "total",                       // number em reais, 2 casas
  quantidadeDeItens: "quantidadeDeItens", // number
  listaUtilizada: "listaUtilizada",     // ItemDoHistorico[]
  correspondencias: "correspondencias", // CorrespondenciasDaCompra
};
```

Caminho: `salas/{salaId}/historico/{YYYY-MM}/notasFiscais` (array no documento do mês).

---

## 4. Comportamento exigido

1. **Ao registrar a nota** (finalizar leitura da NFC-e), além de gravar a compra
   preservada, gravar/atualizar o documento do mês em `historico/{mes}` com o array
   `notasFiscais` contendo a nova nota.
2. Usar `cnpjPelaChaveDeAcesso` e `ufPelaChaveDeAcesso` (US-01) para preencher
   `cnpj` e `uf` automaticamente — **nunca** deixar o usuário digitar.
3. `nomeDaLoja` e `dataDeEmissao` vêm do parser da SEFAZ (leitura best-effort no HTML
   por rótulo/bloco do emitente); quando o portal não os mostra, o campo é omitido e
   a tela cai no mês derivado da chave.
4. `total` = soma dos `totalPrice` dos itens da nota (já calculado no parser).
5. `quantidadeDeItens` = `itens.length`.
6. `listaUtilizada` = cópia da lista viva **no momento da leitura** (snapshot).
7. `correspondencias` = vínculos confirmados pelo usuário nessa nota.
8. **Escrita pelo ponto único** (`escreverNoFirestore`):
   - `operacao: "updateDoc"` com `arrayUnion` ou leitura-modificação-escrita do array
   - `chaveDeDeduplicacao: "notaFiscal:{chaveDeAcesso}"` (idempotente)
   - prioridade `"high"` (a nota é o cano de entrada)
8. **Leitura tolera schema antigo:** o adaptador (`traducao.ts`) já lê campos novos
   e antigos. US-02 só garante que **grava o novo**.

---

## 5. Invariantes

- ❌ Nenhum campo financeiro dos itens alterado (`qty`, `price`, `totalPrice`,
  `financialIntegrity` intocados).
- ❌ Nenhuma escrita fora de `escreverNoFirestore`.
- ❌ `cnpj`/`uf` **nunca** editáveis pelo usuário — derivados da chave.
- ✅ Idempotência: registrar a mesma `chaveDeAcesso` duas vezes não duplica.
- ✅ Falha ao gravar metadados **não** derruba a conferência (registra degradação).

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/nfce/historicoDaNota.ts` | gravar `notasFiscais[]` no histórico do mês (com CNPJ/UF da chave) |
| `src/servicos/nfce/metadadosDoHtml.ts` | **novo** — lê loja e data de emissão do HTML da SEFAZ |
| `src/servicos/nfce/tipos.ts` · `analisarHtmlDaNfce.ts` · `consultaDaNfce.ts` | propagar `nomeDaLoja`/`dataDeEmissao` no resultado |
| `src/servicos/nfce/comprasPreservadas.ts` | carregar os metadados na `NotaPendente` |
| `src/servicos/nfce/chaveDeAcesso.ts` · `registro.ts` | mês da chave em fonte única (`AAAA-MM`) e chave alfanumérica |
| `src/servicos/nfce/validarNfce.ts` | `ACCESS_KEY_RE` aceita CNPJ alfanumérico |
| `src/servicos/persistencia/esquema.ts` | campos novos em `CAMPOS_DA_NOTA_FISCAL` |
| `src/servicos/persistencia/comprasPreservadas.ts` | valida a chave pelo layout único |
| `src/componentes/DialogoDaNotaFiscal` · `ModalDeDetalheDoMes` | exibir loja/data/CNPJ/UF |
| `src/servicos/nfce/__tests__/historicoDaNota.test.ts` | testes de gravação/leitura |

**Não tocar:** UI da aba de metadados (E1), hooks de conferência, `localStorage` (US-03).

> **Rules não mudaram:** as regras atuais de `historico/{recordId}` aceitam create/update
> livre, então os campos novos passam sem alteração. Validação aditiva de `notasFiscais[]`
> nas rules fica registrada como dívida (evita deploy desnecessário, §8.4).

---

## 7. Critérios de aceite (testáveis)

1. Registrar nota → documento do mês em `historico/{YYYY-MM}` tem `notasFiscais[]`
   com 1 entrada contendo todos os campos obrigatórios.
2. Registrar a **mesma** `chaveDeAcesso` duas vezes → **uma** entrada no array
   (idempotência).
3. `cnpj` e `uf` conferem com o derivado da chave (US-01).
4. `nomeDaLoja`, `dataDeEmissao`, `total`, `quantidadeDeItens` vêm do parser.
5. Ler o mês no Firestore → dados vêm no schema novo (campos em PT-BR).
6. Ler mês antigo (schema anterior à migração) → adaptador traduz e devolve igual.
7. Falha simulada na gravação → conferência continua, degradação registrada.
8. Nota cujo HTML não traz loja/data → campos omitidos, sem valor inventado.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
# npm run validar:regras — só se `firestore.rules` for tocado (nesta entrega, não foi)
```

Verde nos cinco. Commit: `feat(nfce): grava metadados da nota no historico`. PR para `dev`.

---

## 9. Ordem de deploy (janela §14)

1. **PR A** — só `firestore.rules` aditivas (aceita schema antigo e novo).
2. **PR B** — app gravando campos novos (este contrato).
3. **PR C** (após 2 semanas) — remove schema antigo das rules.

Nunca A e B no mesmo merge.