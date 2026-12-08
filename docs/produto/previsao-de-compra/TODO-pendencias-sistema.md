# TODO — Pendências do Sistema (pós-sprint 07)

> Fonte: `AGENTS.md` §11 + auditoria completa do código.  
> **Regra:** cada item é independente; execute um por vez, valide gates (`test`/`lint`/`typecheck`/`build`) antes de ir para o próximo.  
> Deploy/migração/rules **só com autorização explícita no ato** (§8.18).

---

## 1. Executar `--apply` do reprocessamento de nomes (já entregue)

**Objetivo:** Gravar os 121 nomes transcritos no histórico de 3 salas (simulação já validada).

**Passos:**
1. Gerar ADC temporário a partir do `refresh_token` do `firebase-tools`:
   ```powershell
   $cfg = "$env:USERPROFILE\.config\configstore\firebase-tools.json"
   $j = Get-Content $cfg -Raw | ConvertFrom-Json
   $adc = Join-Path $env:TEMP "vapolist-adc-aplicar.json"
   $json = @{
     type = "authorized_user"
     client_id = "563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com"
     client_secret = "j9iVZfS8kkCEFUPaAeJV0sAi"
     refresh_token = $j.tokens.refresh_token
   } | ConvertTo-Json
   [System.IO.File]::WriteAllText($adc, $json)
   $env:GOOGLE_APPLICATION_CREDENTIALS = $adc
   $env:FIREBASE_PROJECT_ID = "smartshoppinglist-efc2f"
   ```
2. Rodar **simulação final** para confirmar diff idêntico:
   ```bash
   npm run reprocessar:nomes
   ```
3. **Com autorização explícita do usuário**, rodar `--apply`:
   ```bash
   npm run reprocessar:nomes:aplicar
   ```
4. Verificar que o backup JSON foi criado em `backup/reprocessamento-de-nomes/`.
5. Rodar gates:
   ```bash
   npm run test && npm run lint && npx tsc -p tsconfig.app.json --noEmit && npm run build
   ```
6. Apagar ADC temporário:
   ```powershell
   Remove-Item -Force $adc -ErrorAction SilentlyContinue
   ```

**Critério de aceite:** 0 alterações na 2ª simulação (idempotência); nenhum campo financeiro tocado; logs mostram apenas nomes expandidos (`Amac` → `Amaciante`, `L4p3` → `Leve 4 Pague 3`, etc.).

---

## 2. Backup manual do Firestore + migração do schema (`scripts/migracao/migrar.mjs --apply`)

**Objetivo:** Aplicar a tradução de campos/coleções do schema persistido (PT-BR) em produção.

**Pré-requisito:** Backup completo do banco (responsabilidade do usuário, §8.18).

**Passos:**
1. **Usuário executa backup manual** (fora do repo):
   ```bash
   gcloud firestore export gs://<seu-bucket>/vapolist-backup-$(date +%F) --project=smartshoppinglist-efc2f
   ```
   Confirmar que o export terminou com sucesso no Console do Cloud.
2. Validar que as rules atuais aceitam **os dois esquemas** (já deployadas na fase 14).
3. **Com autorização explícita**, rodar migração:
   ```bash
   npm run migrar -- --apply
   ```
   (o script usa `firebase-admin` com o mesmo ADC do item 1).
4. Verificar logs: cada documento migrado mostra `campo_antigo → campo_novo` e `coleção_antiga → coleção_nova`.
5. Rodar gates:
   ```bash
   npm run test && npm run lint && npx tsc -p tsconfig.app.json --noEmit && npm run build
   ```
6. **Aguardar 2 semanas** (janela de compatibilidade) antes do item 3.

**Critério de aceite:** Script termina sem erros; contagem de documentos lidos = migrados; 0 falhas de validação.

---

## 3. Trocar coleções `items` → `itens` (após janela de 2 semanas)

**Objetivo:** Remover o schema antigo das rules e do código; consolidar só `itens`.

**Passos:**
1. Confirmar que passaram **≥ 2 semanas** desde o deploy das rules de janela (item 2).
2. Atualizar `firestore.rules`:
   - Remover blocos que aceitam `items`/`name`/`qty`/`price`/`totalPrice`/`editVersion`.
   - Manter só validações do schema novo (`itens`/`nome`/`quantidade`/`preco`/`precoTotal`/`versaoEdicao`).
3. Deploy das rules **com autorização explícita**:
   ```bash
   firebase deploy --only firestore:rules --project smartshoppinglist-efc2f
   ```
4. Remover do código:
   - `src/servicos/persistencia/traducao.ts` (funções `lerCampoAntigo`, `escreverDoisEsquemas`).
   - Ajustar `leitura.ts` para ler **só** campos novos.
   - Remover testes de compatibilidade (`regrasDaJanela.test.ts` vira obsoleto → apagar).
5. Rodar gates completos.
6. Commit: `chore(persistencia): remover schema antigo apos janela de migracao`.

**Critério de aceite:** Rules compilam; app lê/escreve só schema novo; testes de regra (emulator) verdes.

---

## 4. Renomear campos do DOMÍNIO (fase 14 — junto com item 3)

**Objetivo:** `Item.name` → `nome`, `qty` → `quantidade`, `price` → `preco`, `totalPrice` → `precoTotal`, `editVersion` → `versaoEdicao`, `status` → `status` (já PT-BR), `categoryId` → `idDaCategoria`, `createdAt` → `criadoEm`.

**Passos:**
1. Em `src/tipos.ts` (ou onde `Item` é definido), renomear **todos** os campos da interface.
2. Atualizar **todos** os consumidores (grep por `\.name`, `\.qty`, `\.price`, `\.totalPrice`, `\.editVersion`, `\.categoryId`, `\.createdAt`):
   - `servicos/persistencia/documentosItem.ts` (tradução na fronteira).
   - `servicos/analises/calculos.ts`, `estimativaDaLista.ts`, `observacoesDePreco.ts`, etc.
   - `ganchos/itens/useOperacoesDoItem.ts`, `ganchos/modelos/useGestaoDoHistorico.ts`, etc.
   - Componentes que leem `item.nome`, `item.quantidade`...
3. Ajustar `servicos/persistencia/traducao.ts` (já faz a ponte; só inverter prioridade).
4. Rodar `npx tsc -p tsconfig.app.json --noEmit` → corrigir todos os erros.
5. Rodar `npm run test` → ajustar mocks/asserções.
6. Commit: `refactor(dominio): renomear campos do Item para PT-BR`.

**Critério de aceite:** Typecheck 0 erros; 1.251+ testes verdes; nenhum `item.name`/`item.qty`... no código (exceto em `traducao.ts` que some no item 3).

---

## 5. Traduzir enums persistidos (fase 14 — junto com item 4)

**Enums alvo:**
- `MotivoDoAjuste`: `OK` → `OK`, `UNIT_DUPLICATED_FROM_TOTAL` → `UNIDADE_DUPLICADA_DO_TOTAL`, `TOTAL_PRIORIZED_RECALCULATION` → `TOTAL_PRIORIZADO_RECALCULO`, `SINGLE_PRICE_TREATED_AS_TOTAL` → `PRECO_UNICO_TRATADO_COMO_TOTAL`
- `ConfiancaFinanceira`: `HIGH` → `ALTA`, `MEDIUM` → `MEDIA`, `LOW` → `BAIXA`
- `kind` da escrita: `direct` → `direto`, `queued` → `enfileirado`, `error` → `erro`
- `kind` da adição: `added` → `adicionado`, `merged` → `mesclado`, `error` → `erro`

**Passos:**
1. Renomear valores nos tipos (em `src/tipos.ts` ou arquivos dedicados).
2. Atualizar `servicos/persistencia/traducao.ts` para traduzir na leitura/escrita (o banco ainda tem valores antigos durante a janela).
3. Atualizar todos os `switch`/`case` e comparações de string no código.
4. **Não traduzir** os valores já gravados no banco — a tradução acontece na fronteira (`traducao.ts`).
5. Rodar gates.
6. Commit: `refactor(persistencia): traduzir enums persistidos para PT-BR`.

---

## 6. Validação aditiva de `notasFiscais[]` nas rules (dívida E0-2)

**Objetivo:** Rules de `historico/{recordId}` validem `nomeDaLoja`/`dataDeEmissao`/`cnpj`/`uf` dentro de `notasFiscais[]`.

**Passos:**
1. Editar `firestore.rules`:
   ```rules
   function notaFiscalValida(nota) {
     return nota.nomeDaLoja is string && nota.nomeDaLoja.size() > 0
         && nota.dataDeEmissao is string && nota.dataDeEmissao.matches(/^\d{4}-\d{2}-\d{2}$/)
         && nota.cnpj is string && nota.cnpj.size() == 14
         && nota.uf is string && nota.uf.size() == 2
         && nota.chaveDeAcesso is string && nota.chaveDeAcesso.size() == 44
         && nota.total is number && nota.total >= 0
         && nota.quantidadeDeItens is int && nota.quantidadeDeItens > 0
         && (!nota.itens.hasAny() || nota.itens.all(i => itemDaNotaValido(i)));
   }
   ```
   Adicionar no `allow create, update` do `historico/{recordId}`.
2. Testar no emulator:
   ```bash
   npm run validar:regras
   ```
   (roda `servicos/persistencia/__tests__/regrasDaJanela.test.ts` — adicionar casos para `notasFiscais[]`).
3. **Com autorização explícita**, deploy:
   ```bash
   firebase deploy --only firestore:rules --project smartshoppinglist-efc2f
   ```
4. Commit: `fix(rules): validar campos de notasFiscais no historico`.

---

## 7. Remover `nfce/registro.ts` (código morto)

**Objetivo:** Apagar módulo que só tem consumidores de teste; anti-duplicata real usa Firestore.

**Passos:**
1. Confirmar: `grep -r "from.*registro" src/` → só aparece em testes.
2. Apagar:
   - `src/servicos/nfce/registro.ts`
   - `src/servicos/nfce/__tests__/registro.test.ts` (se existir)
3. Ajustar `src/servicos/nfce/index.ts` (se reexportava).
4. Rodar gates.
5. Commit: `chore(nfce): remover registro.ts morto`.

---

## 8. Fechar SSRF no proxy (`api/lookup-nfce.ts` — redirecionamento HTTP)

**Objetivo:** `axios` seguir `Location` **só** se destino passar por `isPrivateIp` + `SEFAZ_HOST_RE`.

**Passos:**
1. Em `api/lookup-nfce.ts`, trocar `maxRedirects: 5` por `maxRedirects: 0`.
2. Implementar loop manual (máx. 3 saltos):
   ```ts
   for (let hop = 0; hop < 3; hop++) {
     const resp = await axios({ ...config, maxRedirects: 0, validateStatus: s => s < 500 });
     const loc = resp.headers.location;
     if (!loc) break;
     const nextUrl = new URL(loc, resp.config.url).toString();
     if (!urlPermitida(nextUrl)) throw new ErroDeDestinoRecusado(nextUrl);
     config.url = nextUrl;
   }
   ```
   Reutilizar `isPrivateIp` e `SEFAZ_HOST_RE` de `api/_utils.ts` / `src/servicos/nfce/hostDaSefaz.ts`.
3. Aplicar **tanto** no fetch principal quanto no iframe.
4. No `catch` do iframe, **relançar** `ErroDeDestinoRecusado` (não cair no fallback HTML).
5. Testes: adicionar 7 casos em `apiDaNfce.test.ts` (já existem base: segue SEFAZ, recusa host externo, 169.254..., downgrade http, excesso saltos, redirect relativo iframe, redirect externo iframe).
6. **Deploy da Vercel Function** exige autorização explícita (não é `firebase deploy`).
7. Commit: `fix(nfce): validar redirect SSRF no proxy`.

---

## 9. Adaptador de persistência do dicionário semântico

**Objetivo:** `servicos/semantico/repositorio.ts` não deve conhecer schema persistido (`semanticDictionary`, campo `eans`).

**Passos:**
1. Criar `servicos/persistencia/dicionarioSemantico.ts` com:
   - `escreverEntrada(chave, entrada)` → usa `escreverNoFirestore` com caminho `dicionarioSemantico/{chave}`.
   - `lerEntrada(chave)` → lê e traduz para tipo de domínio `EntradaDoDicionarioSemantico`.
   - `buscarPorEan(ean)` → query no Firestore (substitui `buscarNoFirestorePorEan`).
2. `repositorio.ts` passa a chamar **só** o adaptador (nada de `db.collection('semanticDictionary')`).
3. Remover `buscarNoFirestorePorEan` do repositório (já não tem consumidor de produção desde a rodada S1).
4. Remover filtro `consulta:ean:*` das métricas (`semantico/metricas.ts`) e seu teste.
5. Rodar gates.
6. Commit: `refactor(semantico): adaptador de persistencia do dicionario`.

---

## 📋 Ordem Recomendada de Execução

| Ordem | Item | Tipo | Requer Autorização? |
|-------|------|------|---------------------|
| 1 | `--apply` reprocessamento nomes | Script | **Sim** (no ato) |
| 2 | Backup manual + `migrar.mjs --apply` | Migração | **Sim** (backup manual + apply) |
| 3 | Trocar coleções `items`→`itens` | Rules + Código | **Sim** (deploy rules) |
| 4 | Renomear campos do domínio `Item` | Refatoração | Não |
| 5 | Traduzir enums persistidos | Refatoração | Não |
| 6 | Validar `notasFiscais[]` nas rules | Rules | **Sim** (deploy rules) |
| 7 | Remover `nfce/registro.ts` | Limpeza | Não |
| 8 | Fechar SSRF no proxy | Segurança | **Sim** (deploy Vercel Function) |
| 9 | Adaptador dicionário semântico | Refatoração | Não |

---

## ✅ Checklist de Gates (cada item)

```bash
npm run test           # 1.251+ testes verdes
npm run lint           # 0 erros, 0 warnings
npx tsc -p tsconfig.app.json --noEmit  # 0 erros
npm run build          # verde (workaround esbuild se precisar)
```

> **Nota:** Itens 3, 4, 5 **devem ser feitos juntos** (fase 14 completa) para não criar vocabulários mistos no mesmo arquivo. Itens 1, 2, 6, 8 são independentes e podem ser feitos em qualquer ordem.

---

## 🔗 Referências

- `AGENTS.md` §11 (todas as decisões registradas)
- `docs/processo/FLUXO-DE-BRANCHES.md` (fluxo obrigatório: sprint → PR → dev → release → main)
- `docs/architecture/OPERATIONAL_ARCHITECTURE.md` (arquitetura vigente)
- `src/servicos/persistencia/esquema.ts` (schema PT-BR fonte única)
- `scripts/migracao/migrar.mjs` (script de migração)
- `firestore.rules` (rules atuais com janela de 2 formatos)