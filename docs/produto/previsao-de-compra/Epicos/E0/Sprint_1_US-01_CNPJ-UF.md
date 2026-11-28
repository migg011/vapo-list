# Contrato — Sprint E0-1: CNPJ e UF pela chave de acesso

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A chave de acesso da NFC-e tem 44 dígitos. Os dígitos 3–16 (índices 2–15, base 0)
contêm o **CNPJ** (14 dígitos) e o dígito 2 (índice 1) contém o **código da UF**
(IBGE). Hoje o app não extrai isso — os metadados da nota ficam só no `localStorage`
(`nfce/registro.ts`) e não sobem para o Firestore.

Extrair CNPJ/UF abre caminho para:
- Agrupar compras por loja (CNPJ) na base de preços (E3)
- Mostrar loja/local na aba de metadados (E1)
- Escopo em cascata: mesma loja → todas as lojas → categoria (US-16)

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-01 | Duas funções puras: `cnpjPelaChaveDeAcesso(chave)` e `ufPelaChaveDeAcesso(chave)` |
| US-01b | `ErroDeValidacao` se a chave não tem 44 dígitos numéricos |
| US-01c | Testes com chaves reais (fixo: `35240112345678901234550010000000011234567890`) |

**Fora de escopo:** gravação no Firestore, UI, metadados completos da nota (são US-02).

---

## 3. Modelo de dados

**Nenhum.** Funções puras, sem estado, sem I/O.

Tabela de UF (código IBGE → sigla) — constante em `src/constantes/uf.ts` (novo):

```ts
export const UF_POR_CODIGO_IBGE: Readonly<Record<string, string>> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA",
  "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE",
  "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE",
  "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT",
  "52": "GO", "53": "DF",
};
```

---

## 4. Comportamento exigido

1. `cnpjPelaChaveDeAcesso(chave: string): string` — devolve os 14 dígitos do CNPJ
   (posições 3–16 da chave, base 1) **sem formatação** (só dígitos).
2. `ufPelaChaveDeAcesso(chave: string): string` — devolve a sigla da UF (ex.: "SP")
   usando a tabela acima. Código inválido → `ErroDeValidacao`.
3. Validação prévia: `chave` deve ter **exatamente 44 caracteres** e **só dígitos**.
   Falha → `ErroDeValidacao("Chave de acesso inválida: ...")`.
4. Funções **puras**, exportadas de `src/servicos/nfce/chaveDeAcesso.ts` (novo).
5. Zero dependências externas (Firebase, rede, `localStorage`).

---

## 5. Invariantes

- ❌ Nenhum `any`, `catch {}`, `return null` silencioso.
- ❌ Nenhuma escrita no Firestore.
- ❌ Nenhuma UI.
- ✅ Tipagem estrita, nomes em PT-BR, testes em `__tests__/`.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/constantes/uf.ts` | **novo** — tabela UF por código IBGE |
| `src/servicos/nfce/chaveDeAcesso.ts` | **novo** — `cnpjPelaChaveDeAcesso`, `ufPelaChaveDeAcesso` |
| `src/servicos/nfce/__tests__/chaveDeAcesso.test.ts` | **novo** — testes puros |
| `src/servicos/nfce/index.ts` | reexport das novas funções (se houver barrel) |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, componentes, hooks.

---

## 7. Critérios de aceite (testáveis)

1. Chave válida de 44 dígitos → CNPJ de 14 dígitos correto.
2. Chave válida → UF correta (ex.: chave começando com `35` → "SP").
3. Chave com 43 dígitos → `ErroDeValidacao`.
4. Chave com letra → `ErroDeValidacao`.
5. Código UF inexistente (ex.: `99`) → `ErroDeValidacao`.
6. Chave real de nota paulista (fixa no teste) → CNPJ e UF esperados.
7. Funções não lançam em entrada válida; lançam `ErroDeValidacao` em inválida.

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(nfce): extrai CNPJ e UF da chave de acesso`. PR para `dev`.

---

## 9. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Tabela UF incompleta | Tabela oficial IBGE tem 27 entradas; testar todas no array |
| Chave de acesso com formato diferente (NFC-e vs NF-e) | NFC-e e NF-e usam o mesmo layout de 44 dígitos; validar só comprimento e dígitos |
| Performance | Função pura O(1); sem I/O — irrelevante |