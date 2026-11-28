# Épico E2 — Conferência aprendida

> **Status:** ✅ **CONCLUÍDO** (sprints 1 e 2 de 2025–2026)
>
> **Objetivo:** A casa aprende o par `produto fiscal ↔ produto planejado` e para de
> perguntar a mesma coisa todo mês. O usuário pode esquecer o que a casa aprendeu.
>
> **Dependência:** E0 **não** é pré-requisito (E2 foi entregue antes de E0 por decisão
> de produto — o aprendizado funciona só com nome fiscal normalizado).

---

## Histórias (todas ✅)

| Sprint | História | Título | Commit |
|---|---|---|---|
| 1 | US-10 | Apelido **produto da lista ↔ produto fiscal** persistido por sala | `af0c7b6` |
| 1 | US-11 | Casamento automático por apelido antes do fuzzy | `af0c7b6` |
| 1 | US-12 | Nunca casar por engano (sabão × sabonete não casa) | `af0c7b6` |
| 1 | US-13 | Estados de conferência explícitos na tela | `af0c7b6` |
| 2 | US-27 | **Desaprender** um apelido (botão "esquecer") | `8db4e24` |
| 2 | US-28 | Ver o que a casa aprendeu (lista recolhível) | `8db4e24` |
| 2 | US-29 | Apelidos em tempo real (`onSnapshot`) | `acac038` |

---

## O que foi entregue

- **Subcoleção** `salas/{sala}/apelidos/{chave}` com chave determinística
  (`chaveDoApelido` = nome fiscal normalizado, ordenado, hífenizado, ≤100 chars).
- **Regra de delete** aberta para **qualquer membro** da sala (autorizado explicitamente).
- **Conferência** consulta apelido **antes** de fingerprint/dedupKey/fuzzy.
- **Apelido órfão** (plano não existe mais) não casa nada.
- **Linha aprendida** = `confirmado` + `aprendido: true` → sem botão "Desfazer".
- **Tempo real:** `carregarApelidos` usa `onSnapshot`; cancela na troca de sala/desmontagem;
  ignora eventos atrasados.

---

## Arquivos principais

| Arquivo | Papel |
|---|---|
| `src/servicos/salas/chaveDoApelido.ts` | chave determinística |
| `src/servicos/salas/apelidosDeProduto.ts` | `carregarApelidos` (onSnapshot), `registrarApelidoDeProduto`, `esquecerApelidoDeProduto` |
| `src/ganchos/modelos/useComprasPreservadas.ts` | estado local dos apelidos por sala, orquestra aprender/esquecer |
| `src/servicos/analises/compararPlanejadoComComprado.ts` | `encontrarAprendido` — apelido vence heurística |
| `src/componentes/ComparacaoDaCompra/ComparacaoDaCompra.tsx` | renderiza linha aprendida sem "Desfazer", bloco "O que a casa aprendeu" |
| `firestore.rules` | `match /apelidos/{chave}` — membro lê/escreve, dono apaga |

---

## Gates já passados

- `npm run test`: 1.678 testes verdes
- `npm run lint`: limpo
- `npx tsc -p tsconfig.app.json --noEmit`: limpo
- `npm run build`: verde no CI
- `npm run validar:regras`: 38/38 testes de rules verdes

---

## Pendências registradas (não feitas)

- Apelido automático por confiança (só manual por enquanto)
- Derivar chave do fingerprint fiscal quando ele existir
- Histórico de versões do apelido (quem mudou, quando, para quê)
- Editar apelido (hoje só esquece + reconfirma)