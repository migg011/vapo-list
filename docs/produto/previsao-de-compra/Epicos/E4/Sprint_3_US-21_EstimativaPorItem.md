# Contrato — Sprint E4-3: Estimativa por item (opcional, não invasiva)

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_2_US-20_RotuloHonestidade.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

Além do total da lista (US-19), o usuário pode querer ver a estimativa **por item**,
ao lado do campo de quantidade/preço. Isso deve ser **opt-in, não invasivo**:
- Nunca preenche o input de preço/quantidade à força.
- Aparece como dica (placeholder, texto cinza, tooltip) — o usuário decide usar ou ignorar.
- Sem dados, **nada aparece** (não mostra "R$ 0,00" nem "sem base").

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-21 | Componente `EstimativaItem` (em `componentes/ui/` ou `componentes/ItemRow/`) |
| US-21b | Props: `{ estimativa: EstimativaItem; rotuloHonestidade: RotuloHonestidadeProps }` |
| US-21c | Renderiza: texto cinza "≈ R$ X,XX/un" + `<RotuloHonestidade />` (tooltip ou inline) |
| US-21d | **Não invasivo:** não mexe no `value`/`onChange` do input de preço/qty |
| US-21e | Sem estimativa (`precoMediano` null/undefined) → **nada renderiza** |
| US-21e | Integração no `ItemRow` (lista viva) e no `FormularioDeAdicao` (opcional) |

**Fora de escopo:** total da lista (US-19), rótulo (US-20 — componente separado),
degradação visual (US-22), invariante financeira (US-23).

---

## 3. Comportamento exigido

1. Componente `EstimativaItem` em `src/componentes/ui/EstimativaItem.tsx`:
   - Props: `estimativa: EstimativaItem | null` (null = sem base).
   - Se `null` ou `estimativa.precoMediano` falsy → **retorna `null`** (nada renderiza).
   - Senão: `<span className={estilos.valor}>≈ R$ {precoMediano.toFixed(2)}/un</span>`
     + `<RotuloHonestidade {...rotuloHonestidadeProps} />` (pode ser tooltip).
2. Integração no `ItemRow` (lista viva):
   - `ItemRow` recebe `estimativaItem?: EstimativaItem` via props.
   - Se houver, renderiza `EstimativaItem` ao lado do input de preço/qty.
   - CSS: texto menor, cor cinza, `margin-left: 8px`.
3. **Não invasivo:** `EstimativaItem` **não** tem `onChange`, `value`, `ref` nos inputs
   de preço/qty. É só leitura visual.

---

## 4. Invariantes

- ✅ `null` → nada renderiza (sem "R$ 0,00", sem "sem base").
- ✅ Não mexe em `value`/`onChange`/`ref` de inputs — só leitura.
- ✅ `RotuloHonestidade` obrigatório (US-20).
- ❌ Estimativa **não** preenche campo, **não** vira `defaultValue`.

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/componentes/ui/EstimativaItem.tsx` | **novo** |
| `src/componentes/ui/EstimativaItem.module.css` | **novo** |
| `src/componentes/ui/__tests__/EstimativaItem.test.tsx` | **novo** |
| `src/componentes/ItemRow/ItemRow.tsx` | prop `estimativaItem?`, renderiza `EstimativaItem` |
| `src/componentes/ItemRow/__tests__/ItemRow.test.tsx` | teste com/sem estimativa |
| `src/componentes/FormularioDeAdicao/FormularioDeAdicao.tsx` | opcional: mostrar estimativa ao digitar nome |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, hook de estimativa (US-19),
`RotuloHonestidade` (já pronto em US-20).

---

## 6. Critérios de aceite (testáveis)

1. Item com `precoMediano: 12.50` → renderiza "≈ R$ 12,50/un" + rótulo.
2. Item sem estimativa (`null`) → **nada** renderiza (snapshot vazio).
3. `EstimativaItem` não tem `input`, `onChange`, `value`, `ref`.
4. `ItemRow` com `estimativaItem` mostra a dica; sem prop → igual ao antes.
4. `FormularioDeAdicao` (se integrar): ao digitar nome que tem apelido/preço,
   mostra dica **antes** de confirmar — opt-in visual.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(ui): estimativa por item opt-in nao invasiva`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Poluição visual (muitos itens com dica) | CSS discreto (cinza claro, fonte menor); usuário ignora se quiser |
| `FormularioDeAdicao` mostrando estimativa errada (nome parcial) | Só mostra se `nome` tem match exato no apelido ou fingerprint; senão nada |