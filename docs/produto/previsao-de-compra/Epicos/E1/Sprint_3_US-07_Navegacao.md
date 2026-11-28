# Contrato — Sprint E1-3: Navegação mês → nota → compra

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_2_US-06_AbaMetadados.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

O `TelaDeHistorico` já lista os meses. Cada mês (`RegistroDoHistorico`) tem
`notasFiscais[]`. Hoje tocar uma nota abre o `ModalDeDetalheDoMes` com a conferência.
Esta sprint garante que **cada nota seja clicável** e abra o modal com **a compra
daquela nota específica** (itens + metadados + conferência).

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-07 | `TelaDeHistorico`: cada nota na lista é clicável → abre `ModalDeDetalheDoMes` com aquela nota |
| US-07b | `ModalDeDetalheDoMes` recebe `nota: NotaFiscal` e renderiza: aba Metadados (US-06) + aba Compra (US-05) + aba Conferência (já existe) |
| US-07c | Navegação por teclado (Enter/Espaço) e acessibilidade (`role="button"`, `tabIndex`) |

**Fora de escopo:** soma do mês (US-08), trazer itens (US-09).

---

## 3. Comportamento exigido

1. `TelaDeHistorico` itera `historico[mes].notasFiscais` e renderiza cada uma como
   card/botão com: `storeName`, `purchaseDate`, `totalValue`, `itemCount`.
2. Click/Enter → `setSelectedRecord(registroDoMes)` + `setSelectedNota(nota)` +
   `setIsModalOpen(true)`.
3. `ModalDeDetalheDoMes` recebe `record` (o mês) **e** `nota` (a nota específica).
   - Se `nota` vier, renderiza as 3 abas: **Metadados** | **Compra** | **Conferência**.
   - Se não vier (compatibilidade), comportamento atual (mostra o mês todo).
4. Fechar modal → `selectedNota = null`.
5. Acessibilidade: cada nota na lista tem `role="button"`, `tabIndex={0}`,
   `onKeyDown` para Enter/Espaço.

---

## 4. Invariantes

- ❌ Nenhuma escrita no Firestore.
- ❌ Nenhum campo financeiro alterado.
- ✅ Estado do modal controlado pelo pai (`TelaDeHistorico`).
- ✅ `ModalDeDetalheDoMes` continua funcionando sem `nota` (modo mês inteiro).

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/componentes/TelaDeHistorico/TelaDeHistorico.tsx` | notas clicáveis, passa `nota` para o modal |
| `src/componentes/TelaDeHistorico/__tests__/TelaDeHistorico.test.tsx` | testes de navegação |
| `src/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes.tsx` | aceita prop `nota?`, renderiza abas condicionalmente |
| `src/componentes/ModalDeDetalheDoMes/__tests__/ModalDeDetalheDoMes.test.tsx` | testes com `nota` |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, dados de produção.

---

## 6. Critérios de aceite (testáveis)

1. Lista de notas no histórico: cada uma é botão/clicável.
2. Click na nota → modal abre com **aquela** nota (metadados + compra + conferência).
3. `storeName`, `purchaseDate`, `totalValue` do card conferem com a nota aberta.
4. Fechar modal → volta para lista, nota não permanece selecionada.
5. Navegação por teclado: Tab foca a nota, Enter abre modal.
6. Modal sem `nota` (modo legado) continua funcionando.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(historico): navega mes -> nota -> compra`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| `ModalDeDetalheDoMes` já complexo | Prop `nota?` é opcional; modo mês inteiro preservado |
| Estado do modal vazando | `selectedNota` zera no `onOpenChange(false)` |