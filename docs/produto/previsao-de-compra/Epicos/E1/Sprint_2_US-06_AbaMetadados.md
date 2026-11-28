# Contrato — Sprint E1-2: Aba de metadados da nota

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_1_US-05_CompraImutavel.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A compra imutável (US-05) mostra os itens. Falta a **aba de metadados** com:
- Loja (`storeName`)
- CNPJ (formatado: `00.000.000/0000-00`)
- Local (UF + cidade quando houver — o parser da SEFAZ pode trazer cidade)
- Data da compra (`purchaseDate` formatada)
- Total da nota (`totalValue`)
- Número de itens (`itemCount`)
- Chave de acesso (44 dígitos, copiável)
- Link para consulta pública na SEFAZ (quando houver)

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-06 | Componente `AbaMetadadosNota` (nova aba no `ModalDeDetalheDoMes`) |
| US-06b | CNPJ formatado com máscara brasileira |
| US-06c | Chave de acesso copiável (botão copiar + toast "Copiado") |
| US-06d | Link "Consultar na SEFAZ" → abre `https://www.nfce.fazenda.sp.gov.br/consulta?q={chave}` (SP) ou genérico |
| US-06e | Cidade quando o parser trouxer (`DadosDaNfce.city` ou similar) |

**Fora de escopo:** navegação (US-07), soma do mês (US-08), trazer itens (US-09).

---

## 3. Modelo de dados

Lê da nota no histórico (já existe):

```ts
interface MetadadosNota {
  storeName: string;
  cnpj: string;              // 14 dígitos
  uf: string;                // "SP"
  city?: string;             // opcional — parser pode não trazer
  purchaseDate: string;      // "YYYY-MM-DD"
  totalValue: number;
  itemCount: number;
  chaveDeAcesso: string;     // 44 dígitos
}
```

Formatadores:
- `formatarCnpj(cnpj: string): string` → `00.000.000/0000-00` (em `utilitarios/formatacao/cnpj.ts`, novo)
- `formatarDataBrasileira(data: string): string` → `DD/MM/AAAA` (já existe em `utilitarios/formatacao/data.ts`)

---

## 4. Comportamento exigido

1. Nova aba no `ModalDeDetalheDoMes` (ao lado de "Conferência"): **Metadados**.
2. Layout: cards ou description list (`<dl>`), um campo por linha.
3. CNPJ: mostra formatado; `title` mostra só dígitos.
4. Chave de acesso: `monospace`, botão copiar → `navigator.clipboard.writeText` +
   toast "Chave copiada" (usa `useAvisoSuperior`).
5. Link SEFAZ: `<a href="https://www.nfce.fazenda.sp.gov.br/consulta?q={chave}" target="_blank" rel="noopener">`.
   - Só para UF=SP (portal público de SP). Outras UFs: não mostra link ou mostra genérico.
6. Cidade: se `nota.city` existir, mostra "Cidade: {city}/{uf}"; senão só UF.
4. Componente puro, sem escrita, sem efeitos colaterais.

---

## 5. Invariantes

- ❌ Nenhuma escrita no Firestore.
- ❌ Nenhum campo financeiro alterado.
- ✅ `formatarCnpj` pura, testável isoladamente.
- ✅ Componente em `src/componentes/AbaMetadadosNota/` (nova pasta).

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/utilitarios/formatacao/cnpj.ts` | **novo** — `formatarCnpj`, `validarCnpj` |
| `src/componentes/AbaMetadadosNota/AbaMetadadosNota.tsx` | **novo** — componente da aba |
| `src/componentes/AbaMetadadosNota/AbaMetadadosNota.module.css` | **novo** |
| `src/componentes/AbaMetadadosNota/__tests__/AbaMetadadosNota.test.tsx` | **novo** |
| `src/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes.tsx` | adicionar aba "Metadados" |
| `src/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes.module.css` | estilos da aba |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, `nfce/registro.ts`.

---

## 7. Critérios de aceite (testáveis)

1. Aba "Metadados" aparece no `ModalDeDetalheDoMes` ao lado de "Conferência".
2. Todos os 8 campos renderizados com labels corretos.
3. CNPJ mostra `00.000.000/0000-00`; `title` mostra 14 dígitos.
4. Botão copiar chave → toast "Chave copiada" + clipboard preenchido.
5. Link SEFAZ abre URL correta com a chave (só para SP).
6. Cidade aparece quando `nota.city` existe; senão só UF.
7. Componente puro: props mockadas → render estável, zero efeitos.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(compras): aba de metadados da nota fiscal`. PR para `dev`.

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Parser não traz cidade | Campo opcional; não quebra se ausente |
| Link SEFAZ muda | URL fixa do portal SP; se mudar, é ajuste pontual |
| Clipboard API indisponível (HTTP local) | Fallback: `textarea` hidden + `select()` + `execCommand('copy')` |