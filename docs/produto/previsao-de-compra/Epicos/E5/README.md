# Épico E5 — Ciclo da lista

> **Objetivo:** Fechar o ciclo mensal e preparar a lista para o próximo mês, reutilizando
> o que faz sentido (nomes, categorias) e limpando o que não serve (status, quantidades,
> preços de itens comprados).
>
> **Dependência:** **E1 concluído** (compra imutável, metadados, navegação).
>
> **Princípio:** a lista viva é **do usuário** — ele decide o que reutiliza. O app
> sugere, não impõe.

---

## Histórias

| Sprint | História | Título | Status |
|---|---|---|---|
| 1 | US-24 | **"Repetir esta lista"** no fim do ciclo | ⬜ Pendente |
| 2 | US-25 | **"Limpar para o próximo mês"** | ⬜ Pendente |
| 3 | US-26 | Fechamento do mês já existente continua funcionando | ⬜ Pendente |

---

## Dependências entre histórias

```
US-24 (repetir) ──▶ cria nova lista viva
US-25 (limpar) ───▶ zera lista viva atual
  │
  └──────────────▶ US-26 (fechamento existente não quebra)
```

- **US-24** é ação explícita: "Quero a mesma lista do mês passado" → copia itens
  (nomes, categorias) para lista nova, **sem preços, sem status, sem quantidades
  compradas**.
- **US-25** é ação alternativa: "Quero zerar e começar do zero" → zera qty/status
  dos itens atuais, preserva nomes/categorias.
- **US-26** garante que o botão "Finalizar mês" atual (já existe) continua
  funcionando — gera o registro do histórico, não apaga a lista viva até o usuário
  escolher US-24 ou US-25.

---

## Modelo de dados

**US-24 "Repetir":**
```ts
interface RepetirListaInput {
  mesOrigem: string;        // "YYYY-MM" do histórico
  itensParaCopiar: "todos" | "soComprados" | "soPendentes";
}
// Ação: para cada item selecionado → criar novo Item na lista viva:
// { name, categoryId, qty: 1, price: 0, status: "pending", ...defaults }
```

**US-25 "Limpar":**
```ts
interface LimparListaInput {
  preservar: "nomesECategorias" | "tudo"; // default "nomesECategorias"
}
// Ação: para cada item na lista viva:
//   qty = 1
//   price = 0
//   status = "pending"
//   totalPrice = 0
//   financialIntegrity = "OK"
//   versaoEdicao++
//   (name e categoryId intocados)
```

**US-26:** O fluxo atual de `PaginaDeFinalizarMes` → `salvarNotaNoHistorico` →
`limparListaViva` (se houver) continua idêntico. US-24/US-25 são **ações pós-fechamento**,
opcionais, disparadas pelo usuário.

---

## Gates de saída do épico

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

(Sem `firestore.rules` a não ser que US-24 escreva no histórico — não escreve, só lê).

---

## Notas de implementação

- **US-24** lê do histórico (`historico/{mes}/items` ou `notasFiscais[].listaUtilizada`)
  e cria itens novos na lista viva via `useOperacoesDoItem.adicionarItem` (já mescla
  por nome canônico).
- **US-25** itera a lista viva atual e faz `atualizarItem` em lote (via `writeBatch`
  no ponto único).
- **UI:** no `PaginaDeFinalizarMes`, após fechar, mostrar dois botões:
  "Repetir lista" (US-24) e "Limpar para próximo mês" (US-25). O padrão é não fazer
  nada — usuário escolhe.
- **US-26** é teste de regressão: fluxo de fechar mês sem tocar US-24/US-25
  continua idêntico ao hoje.