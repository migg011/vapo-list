# Contrato — Sprint E0-1: CNPJ e UF pela chave de acesso

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A chave de acesso da NFC-e tem 44 posições. As duas primeiras (índices 0–1)
contêm o **código da UF** (IBGE); as posições 7–20 (índices 6–19, base 0) contêm o
**CNPJ** (14 posições). Desde julho de 2026 o CNPJ é **alfanumérico**: as 12
primeiras posições aceitam letras maiúsculas (`A–Z`) e números (`0–9`), e as 2
verificadoras continuam apenas numéricas. Hoje o app não extrai isso — os
metadados da nota ficam só no `localStorage` (`nfce/registro.ts`) e não sobem
para o Firestore.

Extrair CNPJ/UF abre caminho para:
- Agrupar compras por loja (CNPJ) na base de preços (E3)
- Mostrar loja/local na aba de metadados (E1)
- Escopo em cascata: mesma loja → todas as lojas → categoria (US-16)

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-01 | Duas funções puras: `cnpjPelaChaveDeAcesso(chave)` e `ufPelaChaveDeAcesso(chave)` |
| US-01b | `ErroDeValidacao` se a chave não tem 44 caracteres ou foge do layout (UF e data numéricas, CNPJ alfanumérico, verificador numérico) |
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

1. `cnpjPelaChaveDeAcesso(chave: string): string` — devolve o CNPJ de 14 posições
   (posições 7–20 da chave, base 1) **sem formatação**, preservando as letras
   maiúsculas do CNPJ alfanumérico.
2. `ufPelaChaveDeAcesso(chave: string): string` — devolve a sigla da UF (ex.: "SP")
   usando a tabela acima. Código inválido → `ErroDeValidacao`.
3. Validação prévia: `chave` deve ter **exatamente 44 caracteres** e respeitar o
   layout — UF (2 dígitos) + data AAMM (4 dígitos) + CNPJ (12 alfanuméricos
   maiúsculos + 2 verificadores numéricos) + 24 dígitos. Falha →
   `ErroDeValidacao("Chave de acesso inválida: ...")`.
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
| `src/servicos/nfce/constantes.ts` | reexporta a tabela única como `UFS_DO_IBGE` (sem duplicar) |
| `src/servicos/nfce/index.ts` | reexport das novas funções (se houver barrel) |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, componentes, hooks.

---

## 7. Critérios de aceite (testáveis)

1. Chave válida de 44 dígitos → CNPJ de 14 dígitos correto.
2. Chave válida → UF correta (ex.: chave começando com `35` → "SP").
3. Chave com 43 dígitos → `ErroDeValidacao`.
4. Chave com letra fora do CNPJ (UF, data, verificador ou trecho final) →
   `ErroDeValidacao`; letra maiúscula dentro do CNPJ é válida.
5. Código UF inexistente (ex.: `99`) → `ErroDeValidacao`.
6. Chave real de nota paulista (fixa no teste) → CNPJ e UF esperados.
7. Funções não lançam em entrada válida; lançam `ErroDeValidacao` em inválida.
8. Chave com CNPJ alfanumérico → CNPJ devolvido com as letras preservadas.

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
| Chave de acesso com formato diferente (NFC-e vs NF-e) | NFC-e e NF-e usam o mesmo layout de 44 posições; validar comprimento e layout |
| CNPJ alfanumérico recusado em outros pontos | Fora do escopo desta sprint: `validarNfce.ts` e `dataDeEmissaoPelaChaveDeAcesso` ainda exigem `^\d{44}$`; integrar em US-02/US-03 |
| Performance | Função pura O(1); sem I/O — irrelevante |

---

## 10. Extensão entregue junto (`sprint/04-nota-no-historico`)

Pedido do usuário na mesma entrega: no **histórico de meses** (tela de fechar mês),
cada nota já registrada passa a ter o botão **"Ver nota fiscal"**, que abre um
diálogo com as informações daquela nota e um atalho para o portal da SEFAZ.

| Arquivo | Mudança |
|---|---|
| `src/servicos/nfce/chaveDeAcesso.ts` | `ehChaveDeAcessoValida` e `mesDeEmissaoPelaChaveDeAcesso` |
| `src/servicos/nfce/metadadosDaChave.ts` | **novo** — lê CNPJ/UF/mês e monta o link quando a UF tem portal mapeado |
| `src/utilitarios/formatacao/cnpj.ts` | **novo** — máscara `00.000.000/0000-00` (aceita CNPJ alfanumérico) |
| `src/utilitarios/formatacao/chaveDeAcesso.ts` | **novo** — chave em blocos de 4 |
| `src/constantes/rotulosDoStatus.ts` | **novo** — rótulo PT-BR do status congelado (saiu do modal do mês) |
| `src/componentes/DialogoDaNotaFiscal/**` | **novo** — diálogo com metadados, chave copiável, link e itens |
| `src/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes.tsx` | botão "Ver nota fiscal" por nota e diálogo |

Comportamento:

- CNPJ, UF e mês de emissão vêm da chave (E0-1). Nota sem chave no layout atual
  mostra um aviso honesto e mantém total e itens.
- Total e quantidade de itens vêm do registro do mês (`notasFiscais`).
- Itens fiscais são os `record.items` cujo id começa pelo prefixo da nota.
- Chave copiável em blocos de 4, com toast "Chave copiada".
- Link para `https://www.nfce.fazenda.sp.gov.br/consulta?q={chave}` **apenas em SP**;
  outras UFs mostram os dados sem inventar endereço.
- Nenhuma escrita, nenhum campo financeiro alterado, nenhum schema novo.
