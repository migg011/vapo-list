# Épico E1 — Compra imutável e metadados da nota

> **Objetivo:** Transformar a nota fiscal em uma entidade navegável, somente-leitura,
> com aba de metadados rica (loja, CNPJ, local, data, total, nº de itens, chave).
>
> **Dependência:** **E0 concluído** (metadados no Firestore, CNPJ/UF derivados, registry
> no Firestore). E1 só começa depois que US-02 e US-03 estiverem verdes.
>
> **Critério global:** A "Compra" é imutável — sem botão editar/adicionar/remover.
> A ação "Trazer itens para a lista" é **explícita** e opcional (US-09).

---

## Histórias

| Sprint | História | Título | Status |
|---|---|---|---|
| 1 | US-05 | **Compra** (visão somente-leitura) criada no histórico do mês | ✅ Entregue |
| 2 | US-06 | Aba **Metadados da nota** | ✅ Entregue |
| 3 | US-07 | Navegação mês → nota → compra | ⬜ Pendente |
| 4 | US-08 | Várias notas no mesmo mês, somadas no mês | ⬜ Pendente |
| 5 | US-09 | "Trazer itens para a lista" como ação **explícita** | ⬜ Pendente |

---

## Dependências entre histórias

```
US-05 ──▶ US-06 ──▶ US-07
  │          │
  │          └──────────▶ US-08 (várias notas no mesmo mês)
  │
  └──────────────────────▶ US-09 (ação explícita, opcional)
```

- **US-05** cria a estrutura de dados da compra imutável (já existe em
  `notasFiscais[].itens` + `listaUtilizada` + `correspondencias`).
- **US-06** é a UI da aba de metadados (lê `storeName`, `cnpj`, `uf`, `purchaseDate`,
  `totalValue`, `itemCount`, `chaveDeAcesso`).
- **US-07** é navegação: tocar uma nota no histórico abre a compra + conferência.
- **US-08** garante que o total do mês = soma das notas; cada nota permanece independente.
- **US-09** botão na compra: "Trazer estes itens para a lista viva" — padrão é **não**
  trazer nada; o usuário escolhe.

---

## Gates de saída do épico

Todas as 5 sprints verdes nos gates padrão + `validar:regras` se tocarem rules (US-07
pode tocar rules de leitura do histórico).

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
npm run validar:regras      # se houver mudança de rules
```

---

## Notas de implementação

- **Dados já existem:** US-02 (E0) já grava `notasFiscais[]` com todos os campos.
  US-05 é principalmente **expor** esses dados na UI como "Compra".
- **Imutabilidade:** a compra não tem botões de edição. `status`, `qty`, `price`
  dos itens da compra **não** mudam. A conferência (`correspondencias`) é a única
  coisa mutável — e já existe (sprint 1/2).
- **Navegação:** o histórico do mês (`TelaDeHistorico`) já lista as notas.
  US-07 é tornar cada nota clicável → abre `ModalDeDetalheDoMes` com a compra
  daquela nota.
- **US-08** é validação: `totalValue` do mês = `soma(notasFiscais[i].totalValue)`.
  Já deve ser verdade se US-02 grava corretamente.
- **US-09** é a única ação que **escreve na lista viva** a partir da compra —
  e é **explícita**, opt-in, por item ou em lote.