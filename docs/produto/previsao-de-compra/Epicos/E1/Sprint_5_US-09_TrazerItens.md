# Contrato — Sprint E1-5: "Trazer itens para a lista" como ação explícita

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_4_US-08_SomaMes.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

> **⚠ Desvio registrado (02/12/2026):** a entrega **não** usa
> `useOperacoesDoItem.adicionarItem` — esse caminho arredonda a quantidade para inteiro
> (`validarQuantidade`) e não aceita preço, o que falsificaria 0,970 kg e o valor da
> compra. A entrega real é `servicos/compras/trazerItensParaLista.ts` +
> `useTrazerItensParaLista`, espelhando a importação em lote: mescla por nome canônico,
> preserva o preço do usuário no item existente e grava pelo ponto único com a chave
> `item:trazer:<chave>:<indice>`. Detalhes em `AGENTS.md` §11.

---

## 1. Contexto

A compra é imutável (US-05). O usuário pode querer reutilizar itens de uma compra
passada na lista viva atual. Isso deve ser uma **ação explícita, opt-in** — o padrão
é **não trazer nada**. O usuário escolhe quais itens trazer (ou todos).

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-09 | Botão "Trazer itens para a lista" na aba **Compra** (ou no rodapé do modal) |
| US-09b | Modal de seleção: lista os itens da compra com checkbox; "Selecionar todos" / "Limpar" |
| US-09c | Ao confirmar: cria itens na lista viva (`salas/{sala}/items`) com `status: "pending"`, `qty` da compra, `price` da compra, `categoryId` inferido ou "outros" |
| US-09d | Itens trazidos **não** alteram a compra original (imutável) |
| US-09e | Toast de confirmação: "X itens trazidos para a lista" |

**Fora de escopo:** mesclar itens duplicados (já existe em `useOperacoesDoItem`), estimativa.

---

## 3. Modelo de dados

Entrada: `nota.itens[]` (da compra) → cada um vira `Item` na lista viva:

```ts
// Item da compra (readonly)
interface ItemDaCompra {
  id: string;              // id da nota fiscal (ex.: nfce-<chave>-L1)
  name: string;            // nome fiscal
  qty: number;
  price: number;
  totalPrice: number;
  categoryId?: string;     // pode não ter
}

// Item na lista viva (escrita)
interface ItemParaLista {
  name: string;            // nome fiscal (ou nome planejado se houver apelido?)
  qty: number;
  price: number;
  categoryId: string;      // inferido ou "outros"
  status: "pending";
  // financialIntegrity, versaoAutoridade, etc. — defaults
}
```

**Decisão de nome:** se houver apelido aprendido (sprint 1/2) para o nome fiscal,
usar o `nomePlanejado`; senão, nome fiscal. Isso evita recriar "BISC CHOC 180G"
quando a casa já aprendeu que é "biscoito".

---

## 4. Comportamento exigido

1. Botão "Trazer itens para a lista" aparece na aba **Compra** do `ModalDeDetalheDoMes`.
2. Click → abre `DialogTrazerItens` (novo componente) com:
   - Lista dos itens da compra (`nota.itens`), cada um com checkbox.
   - Header: "Selecionar todos" / "Limpar seleção".
   - Rodapé: "Cancelar" / "Trazer X itens".
3. Ao confirmar:
   - Para cada item selecionado:
     - `nameFinal = apelido?.nomePlanejado ?? item.name` (consulta `apelidos` da sala)
     - `categoryId = inferirCategoria(nameFinal) ?? "outros"`
     - `escreverNoFirestore({ caminho: itemsDaSala(salaId), operacao: "setDoc", dados: novoItem, ... })`
   - Toast: "X itens trazidos para a lista".
4. A compra original (`nota.itens`) **não muda**.
5. Fechar modal sem confirmar → nada acontece.

---

## 5. Invariantes

- ✅ Ação **explícita** — usuário deve clicar no botão, selecionar, confirmar.
- ✅ Padrão: **nenhum item pré-selecionado** (checkboxes vazios).
- ❌ Nenhum campo financeiro da compra alterado.
- ❌ Escrita na lista viva **só** via `escreverNoFirestore` com `chaveDeDeduplicacao`
  (ex.: `item:trazer:<notaId>:<itemIndex>` para idempotência).
- ✅ Falha ao trazer um item → degradação + toast de erro; os outros continuam.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/componentes/DialogTrazerItens/DialogTrazerItens.tsx` | **novo** — modal de seleção |
| `src/componentes/DialogTrazerItens/DialogTrazerItens.module.css` | **novo** |
| `src/componentes/DialogTrazerItens/__tests__/DialogTrazerItens.test.tsx` | **novo** |
| `src/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes.tsx` | botão + integração do dialog |
| `src/ganchos/itens/useOperacoesDoItem.ts` | usar `adicionarItem` (já existe) para criar na lista |
| `src/servicos/categorizacao/categorizador.ts` | `inferirCategoria(nome)` (já existe) |

**Não tocar:** `firestore.rules` (itens da lista já cobertos), `esquema.ts`, compra original.

---

## 7. Critérios de aceite (testáveis)

1. Botão "Trazer itens para a lista" visível na aba Compra.
2. Dialog abre com todos os itens da compra, checkboxes **desmarcados**.
3. "Selecionar todos" marca todos; "Limpar" desmarca todos.
4. Confirmar com 2 itens → 2 itens criados na lista viva (`status: "pending"`).
5. Nomes usam apelido aprendido se houver; senão nome fiscal.
6. `categoryId` inferido ou "outros".
7. Compra original inalterada (teste: `nota.itens` antes = depois).
8. Fechar dialog sem confirmar → zero itens criados.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(compras): trazer itens da compra para a lista viva`. PR para `dev`.

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Duplicar itens que já estão na lista | `useOperacoesDoItem.adicionarItem` já mescla por nome canônico; `chaveDeDeduplicacao` no `escreverNoFirestore` garante idempotência |
| Categoria "outros" em excesso | `categorizador.inferirCategoria` já cobre a maioria; "outros" é fallback seguro |
| Muitos itens de uma vez | `writeBatch` via `escreverNoFirestore` (já suporta lote) |