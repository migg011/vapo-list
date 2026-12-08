# Contrato — Sprint E5-1: "Repetir esta lista" no fim do ciclo

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

> **⚠ Atenção antes de implementar (08/12/2026):** o contrato cita
> `useOperacoesDoItem.adicionarItem` para criar/mesclar os itens. Esse caminho arredonda a
> quantidade para inteiro e não aceita preço (ver desvio do E1-5 em `AGENTS.md` §11).
> Para repetir a lista os itens nascem sem preço, então o arredondamento de quantidade
> ainda precisa ser decidido no contrato — hoje a lista viva aceita fração (0,25).

---

## 1. Contexto

O usuário fechou o mês e quer **recomeçar com a mesma lista** do mês anterior
(nomes, categorias). Não quer copiar preços, quantidades compradas, nem status.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-24 | Botão "Repetir esta lista" no `PaginaDeFinalizarMes` (após fechar) |
| US-24b | Modal de seleção: "Copiar todos" / "Só comprados" / "Só pendentes" / "Selecionar itens" |
| US-24c | Cria itens novos na lista viva: `name`, `categoryId` copiados; `qty: 1`, `price: 0`, `status: "pending"` |
| US-24d | Usa `apelidos` da sala para nomes (se item da compra tem apelido, usa `nomePlanejado`) |
| US-24e | Mescla por nome canônico (já existe em `useOperacoesDoItem.adicionarItem`) |

**Fora de escopo:** "Limpar" (US-25), fechamento existente (US-26).

---

## 3. Comportamento exigido

1. **Botão** "Repetir esta lista" aparece no `PaginaDeFinalizarMes` **após** fechar o mês
   (sucesso de `salvarNotaNoHistorico`).
2. Click → abre `DialogRepetirLista` (novo componente) com:
   - Radio: "Todos os itens" / "Só comprados" / "Só pendentes" / "Selecionar manualmente".
   - Se "Selecionar manualmente" → lista com checkboxes por item.
   - Rodapé: "Cancelar" / "Repetir".
3. Ao confirmar:
   - Para cada item selecionado da compra/listUtilizada:
     - `nameFinal = apelido?.nomePlanejado ?? item.name`
     - `categoryId = item.categoryId`
     - `adicionarItem({ name: nameFinal, categoryId, qty: 1, price: 0, status: "pending" })`
   - `adicionarItem` já mescla por nome canônico (se já existe na lista viva, soma qty).
4. Toast: "X itens repetidos para a nova lista".
5. Lista viva atualizada → usuário continua comprando.

---

## 4. Invariantes

- ✅ **Não copia:** `price`, `totalPrice`, `qty` comprada, `status` comprado/ignorado,
  `financialIntegrity`, `versaoAutoridade`, `versaoSemantica`, `apelidoChaveFiscal`.
- ✅ Novos itens nascem `qty: 1`, `price: 0`, `status: "pending"`, `financialIntegrity: "OK"`.
- ✅ Apelido aprendido (sprint 1/2) melhora o nome copiado.
- ✅ Mescla por nome canônico evita duplicatas.
- ❌ Não escreve no histórico — só na lista viva (`salas/{sala}/items`).

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/componentes/DialogRepetirLista/DialogRepetirLista.tsx` | **novo** |
| `src/componentes/DialogRepetirLista/DialogRepetirLista.module.css` | **novo** |
| `src/componentes/DialogRepetirLista/__tests__/DialogRepetirLista.test.tsx` | **novo** |
| `src/paginas/PaginaDeFinalizarMes.tsx` | botão + integração do dialog |
| `src/ganchos/itens/useOperacoesDoItem.ts` | usar `adicionarItem` (já existe) |
| `src/ganchos/modelos/useComprasPreservadas.ts` | ler `listaUtilizada` do histórico fechado |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, `financeiro/invariantes.ts`,
US-25/US-26.

---

## 6. Critérios de aceite (testáveis)

1. Botão "Repetir esta lista" visível após fechar mês.
2. Dialog abre com 4 opções de seleção.
3. "Todos os itens" → copia todos da `listaUtilizada` (ou `notasFiscais[].itens`).
4. "Só comprados" → filtra `status === "bought"` na origem.
5. "Só pendentes" → filtra `status === "pending"`.
6. "Selecionar manualmente" → checkboxes funcionam.
7. Itens criados na lista viva: `qty=1`, `price=0`, `status="pending"`, nome via apelido se houver.
8. Mescla por nome canônico: se "arroz" já existe na lista, soma qty.
9. Toast de confirmação com contagem.
10. Fechar dialog sem confirmar → zero itens criados.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(compras): repetir lista do mes anterior`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| `listaUtilizada` pode estar vazia (nota sem lista) | Fallback: usar `notasFiscais[].itens` como origem |
| Muitos itens → dialog lento | Virtualização na lista de checkboxes (se > 50 itens) |
| Apelido aponta para nome errado | Usuário vê o nome no dialog antes de confirmar; pode desmarcar |