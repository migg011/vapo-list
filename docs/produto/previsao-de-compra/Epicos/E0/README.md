# Épico E0 — Fundação invisível

> **Objetivo:** Preparar os dados sem mudar nada na tela. Sem isso, tudo o resto é frágil.
>
> **Ordem:** Deve ser concluído **antes** de E1, E3, E4. E2 (já entregue) não depende de E0.
>
> **Critério global:** Nenhuma história deste épico altera UI. São serviços puros, regras de
> Firestore e migração de schema (janela §14).

---

## Histórias

| Sprint | História | Título | Status |
|---|---|---|---|
| 1 | US-01 | Derivar **CNPJ** e **UF** da chave de acesso de 44 posições (CNPJ alfanumérico) | ✅ Concluída em 28/11/2026 |
| 2 | US-02 | Levar metadados da nota (**CNPJ, loja, data, total, itens**) para o registro do mês | ✅ Entregue em 30/11/2026 |
| 3 | US-03 | `localStorage` vira **cache** do anti-duplicata, não fonte de metadados | ✅ Já atendida — ver `AGENTS.md` §11 |
| 4 | US-04 | Garantir que **nada** da nota escreve na lista viva | ✅ Teste de integração (01/12/2026) |

> **Status:** ✅ **Épico concluído em 01/12/2026.** A única dívida é a validação
> aditiva de `notasFiscais[]` nas rules (registrada no `AGENTS.md` §11).

---

## Dependências entre histórias

```
US-01 ──▶ US-02 ──▶ US-03
  │                    │
  └────────────────────┘
         │
         ▼
      US-04 (teste de integração que valida o todo)
```

- **US-01** é função pura, sem I/O — pode ser feita e testada isoladamente.
- **US-02** usa US-01 e escreve no novo schema do histórico (`notasFiscais[]` com
  `storeName`, `purchaseDate`, `cnpj`, `uf`, `totalValue`, `itemCount`).
- **US-03** muda a leitura do anti-duplicata: `nfce/registro.ts` passa a ler do
  Firestore (`notasFiscais[]`) e o `localStorage` vira fallback/cache.
- **US-04** é um teste de integração que importa uma nota e afirma que
  `salas/{sala}/items` **não mudou**.

---

## Gates de saída do épico

Todas as 4 sprints verdes nos gates padrão:

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
npm run validar:regras      # US-02 e US-03 tocam firestore.rules
```

---

## Notas de implementação

- **Schema:** a forma nova do histórico já existe em `servicos/persistencia/esquema.ts`
  (`CAMPOS_DA_NOTA_FISCAL`). US-02 só começa a **gravar** os campos que hoje estão vazios.
- **Janela §14:** a migração do schema (script `scripts/migracao/migrar.mjs`) deve estar
  concluída **antes** de US-02 gravar o formato novo, ou US-02 grava no formato novo e
  lê os dois (padrão do adaptador).
- **Rules:** US-02 e US-03 precisam de `firestore.rules` aditivas (aceitam schema antigo
  e novo). Deploy das rules **antes** do app que grava.
- **Nenhuma UI muda** neste épico. Os componentes atuais continuam funcionando.
  **Exceção entregue com a US-01 (28/11/2026):** o histórico do mês ganhou o botão
  **"Ver nota fiscal"**, que abre os dados da nota já registrada (CNPJ/UF/mês da
  chave, chave copiável, total, itens e link da SEFAZ quando a UF tem portal
  mapeado). É leitura pura — não grava nada.
- **CNPJ alfanumérico (julho/2026):** as 12 primeiras posições do CNPJ aceitam
  `A–Z` e `0–9`; os 2 verificadores seguem numéricos. US-01 já extrai e valida
  esse formato; as validações de QR Code (`nfce/validarNfce.ts`) e de data
  (`dataDeEmissaoPelaChaveDeAcesso`) ainda exigem `^\d{44}$` e ficam para
  US-02/US-03.