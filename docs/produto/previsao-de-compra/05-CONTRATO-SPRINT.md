# Contrato — Sprint 1: conferência aprendida

> Ler junto com `00-VISAO.md`, `01-DESCOBERTA.md`, `02-BACKLOG.md` e
> `docs/processo/FLUXO-DE-BRANCHES.md`.
>
> **Numeração:** os números de sprint passam a contar a partir do modelo de branches
> (25/11/2026). O backlog continua organizado por épicos/histórias; o "Sprint 0/1/2..."
> de `03-SPRINTS.md` é a *sequência planejada*, não o número da branch.

---

## 0. Status (revisado em 25/11/2026)

**Entregue** em `d57adc2` (app) + `51bef7e` (rules), na branch
`sprint/01-conferencia-aprendida`:

| Critério (§8) | Situação |
|---|---|
| 1. Confirmação grava um documento em `salas/{sala}/apelidos/...` | ✅ |
| 2. Confirmar duas vezes não duplica | ✅ (id determinístico) |
| 3. Nota nova casa sem passar por `conferir` | ✅ |
| 4. Antes de aprender, o par cai em `conferir` | ✅ |
| 5. `sabão` × `sabonete` não casa sozinho | ✅ |
| 6. Isolamento entre salas | ✅ (teste + estado guardado com o `idDaSala`) |
| 7. Falha ao aprender não derruba a confirmação | ✅ (degradação, confirmação preservada) |
| 8. Rules no emulador | ✅ (3 testes novos; suíte de regras 38/38) |
| 9. Nenhum valor financeiro muda | ✅ (teste dedicado) |

Gates locais: `test` 114 arquivos / 1.635 testes · `lint` limpo · `tsc` limpo ·
`validar:regras` 38/38. `build` local falha pelo problema conhecido do esbuild
(`Acesso negado`), não pelo diff — e o build **passou no CI** do PR #1.

**PR:** #1 (`sprint/01-conferencia-aprendida → dev`), verde em todos os jobs:
ESLint, TypeScript, Tests (Vitest), Vite Build e Validar regras (emulator). Os jobs
`Deploy to Vercel` e `Deploy Firestore Rules` ficaram `skipped`, como deve ser fora da
`main`.

**Ficou de fora (por escopo, §9) e virou pendência registrada em `AGENTS.md` §11:**
remoção/edição do apelido (desaprender), apelido automático por confiança, e derivar a
chave do fingerprint fiscal. Além disso, o mapa de apelidos é lido **uma vez por sala**
(`getDocs`), não em tempo real — aprendizado feito em outro aparelho só aparece ao
remontar a sala.


## 1. Contexto (por que esta sprint)

A conferência planejado × comprado já existe e funciona **dentro de uma nota**: o usuário
confirma que `BISC CHOC 180G` é o `biscoito` que ele planejou, e o vínculo fica salvo em
`notasFiscais[].correspondencias`.

O problema: **o aprendizado morre naquela nota**. No mês seguinte, o mesmo par volta para
"conferir" e o usuário refaz o mesmo trabalho. Sem isso, qualquer estimativa futura será
calculada sobre um histórico com duplicatas (`biscoito` + `BISC CHOC 180G`), e estimativa
errada com cara de verdade é pior que nenhuma estimativa.

## 2. Objetivo

> Depois de **uma** confirmação, a casa aprende: a próxima compra daquele produto casa
> sozinha, sem perguntar de novo — e sem risco de casar errado.

## 3. Escopo

| ID | Entrega |
|---|---|
| US-10 | Apelido `produto fiscal ↔ produto planejado` persistido **por sala** |
| US-11 | O casamento consulta o apelido **antes** do fingerprint/dedupKey/fuzzy |
| US-12 | Política conservadora: na dúvida, **não** casa (cai em `conferir`) |

## 4. Modelo de dados

Nova subcoleção da sala (nunca global, nunca por usuário):

```
salas/{salaId}/apelidos/{chaveDoApelido}
{
  chaveFiscal: string;        // identidade do produto como vem da nota (normalizada)
  rotuloFiscal: string;       // nome fiscal de exibição, para o usuário reconhecer
  nomePlanejado: string;      // nome que o usuário usa na lista
  fingerprintPlanejado?: string;
  confirmadoEm: Timestamp;    // serverTimestamp
  origem: "manual";           // nesta sprint: só manual
}
```

**Chave do documento:** derivada de `chaveFiscal` (normalização determinística — nunca
`Date.now()`/random; reimportar/confirmar de novo deve sobrescrever o mesmo documento).

**Por que subcoleção e não campo:** o apelido tem ciclo de vida próprio (criado,
sobrescrito, futuramente removido) e não deve engordar o documento do item nem disparar
reescrita da lista inteira.

## 5. Comportamento exigido

1. **Ao confirmar uma correspondência** (fluxo que já existe em `correspondenciasDaCompra`),
   além de gravar o vínculo da nota, gravar também o apelido da sala.
2. **Falha ao gravar o apelido não pode falhar a confirmação da nota.** A confirmação é o
   que o usuário pediu; o apelido é enriquecimento. Falha → `registrarDegradacao`
   (módulo `"ApelidosDeProduto"`, chave estável para não inundar o log).
3. **No casamento**, a ordem é: apelido → fingerprint exato → chave deduplicada → fuzzy.
   O apelido vence os outros níveis (é decisão explícita do humano).
4. **Política conservadora:** nada de casamento automático por similaridade de texto além do
   que já existe hoje. `sabão` × `sabonete` continua **não** casando sozinho.
5. **Apelido não altera nome de item nenhum.** Ele só decide "quem é quem" na conferência.
   `name`/`rawName` seguem como estão (§8.6 — nada de IA/payload tocando identidade exibida).

## 6. Invariantes que não podem ser quebradas

- ❌ Nenhum campo financeiro (`qty`, `price`, `totalPrice`, `financialIntegrity`) tocado.
- ❌ Nenhuma escrita fora de `escreverNoFirestore` (com `caminho`, `operacao`, `dados`,
  `chaveDeDeduplicacao`).
- ❌ Nenhum componente importando Firebase/persistência (§3.1) — o acesso passa por gancho.
- ❌ Nenhum `any`, nenhum `catch {}`, nenhuma exceção engolida.
- ❌ Nenhum identificador em inglês (§2); nada de acento em identificador.
- ❌ Nenhum teste removido, skipado ou enfraquecido.
- ❌ `versaoAutoridade`/`versaoSemantica`/`versaoEdicao` continuam monotônicas.

## 7. Arquivos que esta sprint pode tocar

| Arquivo | Mudança esperada |
|---|---|
| `src/servicos/analises/correspondenciasDaCompra.ts` | devolver/propagar o apelido derivado da confirmação |
| `src/servicos/salas/apelidosDeProduto.ts` (**novo**) | leitura, gravação e normalização da chave |
| `src/servicos/nfce/reconciliarListaComNfce.ts` | consultar apelidos antes do fingerprint (ou serviço equivalente usado pela ingestão real) |
| `src/servicos/persistencia/caminhos.ts` | `caminhosDosApelidos(idDaSala)` |
| `src/servicos/persistencia/esquema.ts` + `traducao.ts` | schema da subcoleção |
| `firestore.rules` | permitir `salas/{sala}/apelidos` só para membros da sala |
| `src/ganchos/modelos/useComprasPreservadas.ts` | orquestrar a gravação do apelido |
| testes em `__tests__/` dos arquivos acima | casos da §8 |

**Não tocar:** componentes visuais (esta sprint não muda tela), `docs/` (exceto este
arquivo), qualquer coisa de estimativa/preço.

## 8. Critérios de aceite (testáveis)

1. Confirmar a correspondência grava **um** documento em `salas/{sala}/apelidos/...`.
2. Confirmar duas vezes o mesmo par **não** cria dois documentos (idempotência).
3. Depois de aprendido, uma nota nova com `BISC CHOC 180G` casa com `biscoito` **sem**
   passar por `conferir`.
4. Antes de aprender, o mesmo par cai em `conferir` (prova de que o apelido é o que mudou).
5. `sabão` × `sabonete` **não** casa automaticamente, nem antes nem depois de existir um
   apelido para outro produto.
6. Apelido de uma sala **não** é visível em outra sala (isolamento §8.8).
7. Falha simulada na gravação do apelido: a confirmação da nota continua válida e a falha
   vira registro de degradação.
8. Regras no emulador: membro da sala escreve; não-membro é recusado; leitura idem.
9. Nenhum valor financeiro do item muda em nenhum dos cenários acima.

## 9. Fora de escopo (não fazer nesta sprint)

- Qualquer estimativa, preço, média, mediana, CNPJ pela chave (é a sprint seguinte).
- Aba de metadados, compra imutável na UI.
- Apelido automático por confiança (só manual agora).
- Tela nova: a confirmação usa o fluxo que já existe.
- Remoção/edição de apelido (registrar em §11 do AGENTS.md quando fizer sentido).

## 10. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build          # obrigatório: toca schema/imports
npm run validar:regras # obrigatório: toca firestore.rules
```

Verde nos cinco, e nenhum teste enfraquecido. Commit em Conventional Commits com scope
PT-BR (`feat(compras): aprende apelido de produto por sala`). PR para `dev`, nunca push
direto em `main`/`dev`.

## 11. Risco conhecido e mitigação

| Risco | Mitigação |
|---|---|
| Apelido errado contamina o futuro | Só nasce de confirmação humana; nunca automático |
| Chave do apelido instável (nome fiscal varia) | Derivar do fingerprint fiscal quando existir; senão da normalização determinística, com teste |
| Crescimento da subcoleção | Uma entrada por produto confirmado por sala; sem histórico de versões nesta fase |
| Colisão entre salas | Caminho sempre inclui `idDaSala`; teste de isolamento |
