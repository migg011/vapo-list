# Contrato — Sprint E1-1: Compra imutável (visão somente-leitura)

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A nota fiscal já é gravada no histórico do mês (US-02, E0) com:
- `notasFiscais[].itens` — itens transcritos da nota (nome fiscal, qty, price, total)
- `notasFiscais[].listaUtilizada` — snapshot da lista viva no momento da leitura
- `notasFiscais[].correspondencias` — vínculos confirmados pelo usuário

Esta sprint expõe esses dados como uma **entidade "Compra"** imutável, somente-leitura,
sem botões de editar/adicionar/remover.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-05 | Componente `CompraImutavel` (ou similar) que renderiza os itens da nota como lista fixa |
| US-05b | Sem botão editar, adicionar, remover, alterar qty/preço |
| US-05c | Mostra: nome fiscal, quantidade, preço unitário, total por item, total da nota |
| US-05d | Badge/label "Compra realizada em {purchaseDate} na {storeName}" |

**Fora de escopo:** aba de metadados (US-06), navegação (US-07), ação "trazer itens" (US-09).

---

## 3. Modelo de dados

Lê do histórico do mês (já existe):

```ts
interface CompraImutavel {
  chaveDeAcesso: string;
  storeName: string;
  purchaseDate: string;      // "YYYY-MM-DD"
  cnpj: string;              // 14 dígitos
  uf: string;                // "SP"
  totalValue: number;        // soma dos itens
  itemCount: number;
  itens: ItemDoHistorico[];  // { id, name, qty, price, totalPrice, status, ... }
  listaUtilizada: ItemDoHistorico[];  // snapshot da lista viva
  correspondencias: CorrespondenciasDaCompra;
}
```

---

## 4. Comportamento exigido

1. Componente recebe `nota: NotaFiscal` (do `historico[mes].notasFiscais[i]`).
2. Renderiza tabela/lista dos `nota.itens` com colunas:
   - Nome fiscal (`name`)
   - Quantidade (`formatarQuantidade(qty)`)
   - Preço unitário (`formatarMoeda(price)`)
   - Total (`formatarMoeda(totalPrice)`)
3. Rodapé com total da nota (`formatarMoeda(nota.totalValue)`).
4. Cabeçalho: "Compra realizada em {formatarData(purchaseDate)} na {storeName}".
5. **Zero interação de edição:** sem input, sem botão +/-, sem switch de status.
6. A conferência (`correspondencias`) **não** aparece aqui — fica na aba "Conferência"
   (que já existe em `ComparacaoDaCompra`).
7. Componente puro, sem efeitos colaterais, testável com props mockadas.

---

## 5. Invariantes

- ❌ Nenhum campo financeiro alterado (`qty`, `price`, `totalPrice` intocados).
- ❌ Nenhuma escrita no Firestore.
- ❌ Nenhum `useState` que mude os dados da compra.
- ✅ Props tipadas (`NotaFiscal` de `tipos.ts`).
- ✅ Componente em `src/componentes/CompraImutavel/` (nova pasta, padrão PascalCase).

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/componentes/CompraImutavel/CompraImutavel.tsx` | **novo** — componente principal |
| `src/componentes/CompraImutavel/CompraImutavel.module.css` | **novo** — estilos |
| `src/componentes/CompraImutavel/index.ts` | barrel export |
| `src/componentes/CompraImutavel/__tests__/CompraImutavel.test.tsx` | **novo** — testes de render |
| `src/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes.tsx` | integrar `CompraImutavel` no modal |
| `src/componentes/TelaDeHistorico/TelaDeHistorico.tsx` | passar nota selecionada para o modal |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, hooks de conferência,
`nfce/registro.ts`, `nfce/historicoDaNota.ts`.

---

## 7. Critérios de aceite (testáveis)

1. `CompraImutavel` renderiza todos os itens da nota com nome, qty, preço, total.
2. Total da nota no rodapé confere com `nota.totalValue`.
3. Cabeçalho mostra data formatada e nome da loja.
4. **Zero** elementos interativos de edição (input, button +/-, switch, select).
5. Props mockadas → snapshot de render estável.
6. Integrado no `ModalDeDetalheDoMes`: ao abrir uma nota do histórico, a compra aparece.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(compras): compra imutavel como visao somente-leitura`. PR para `dev`.

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Duplicar lógica de formatação | Usar `formatarMoeda`, `formatarQuantidade`, `formatarData` de `utilitarios/formatacao/` |
| `ModalDeDetalheDoMes` já complexo | `CompraImutavel` é componente isolado; o modal só o recebe como prop |
| Acessibilidade | Tabela semântica (`<table>`), headers, `aria-label` no total |