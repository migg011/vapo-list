# Estado atual — previsão de compra (atualizado em 28/11/2026)

> Leitura do código e do histórico, não do plano. Base: `git log 25b51ab..HEAD` (18 commits).
> Serve para o backlog não pedir de novo o que já foi feito — e para achar o que ficou pela metade.

## 1. Commits recentes e o que entregaram

| Commit | Entrega | História do backlog |
|---|---|---|
| `0396950` feat(compras): compara planejamento com produtos da nota | `compararPlanejadoComComprado` + `ComparacaoDaCompra` (estados `encontrado`/`confirmado`/`conferir`/`semCorrespondencia`) | **US-13 ✅** + parte de **US-05** |
| `eaa6aa3`, `70595ea`, `739dc76` | exige/usa tipo de produto na sugestão de conferência; distingue compostos; preserva nome original | suporte de **US-12** (reduz falso positivo) |
| `f52a243` feat(compras): confirma correspondência planejada | vínculo manual persistido (`correspondencias`), com trava de concorrência | **US-10 parcial** |
| `72197c1` test(compras) | cobertura da conferência e da preservação | — |
| `73a7e62`, `745c4a9`, `d3a0e80`, `e819264`, `52528dc`, `a3513e8`, `17fe1b1`, `835641f`, `0180c8d` | expansão de abreviações fiscais, medidas, categorias novas | insumo do **E2** |
| `21c96c6`, `f9cdefe`, `1182aff` | participantes (apelidos repetidos, celular), menu | fora desta frente |
| `afbb72b` | CI/Vercel | fora desta frente |

## 2. O que **não** está feito

| Item | Estado |
|---|---|
| **US-10 de verdade** (apelido que generaliza) | ✅ **entregue na sprint 1** (`d57adc2`): ao confirmar, o par `nome fiscal → nome planejado` vira `salas/{sala}/apelidos/{chave}`, e a conferência consulta o apelido antes da heurística |
| US-10b (US-27) desaprender (remover apelido) | ✅ entregue nos PRs #2/#3: membros podem esquecer o apelido sem desfazer a confirmação da nota |
| US-10c (US-29) propagação em tempo real do apelido | ✅ implementada na continuação da sprint 2: `onSnapshot` atualiza o mapa e cancela na troca de sala/desmontagem |
| US-01 CNPJ/UF pela chave de acesso | ❌ não existe (`grep cnpj` só acha fixture de teste) |
| US-02 metadados da nota no Firestore | ❌ `storeName`/`purchaseDate` seguem só em `nfce/registro.ts` (localStorage) |
| US-05 Compra imutável na UI | ⚠️ parcial: existe comparação dentro do mês, mas não a "compra somente-leitura" como entidade navegável |
| US-06 aba de metadados | ❌ não existe |
| US-14..US-18 base de preços | ❌ não existe |
| US-19..US-23 estimativa | ❌ não existe |

## 3. Achado de manutenção (não consertar de passagem — §8.15/§11)

`reconciliarListaComNfce` e `adicionarItensDeImpulso` (`servicos/nfce/reconciliarListaComNfce.ts`)
**não têm mais consumidor de produção** — só os testes. A ingestão real passa por
`useComprasPreservadas` → `persistencia/comprasPreservadas` → `notasFiscais[]`.

Consequência boa: a lacuna **L1** ("a nota polui a lista viva") parece já resolvida na
prática, porque o caminho que escrevia itens na lista não é mais chamado.
Consequência a registrar: ~300 linhas com cobertura de teste e zero uso real — candidato a
remoção em fase própria (mesmo padrão da fase 13 da reforma).

## 4. O que isso muda no plano

1. **E2 está fechado** (sprint 1): a casa aprende o par fiscal ⇄ planejado e para de
   perguntar o mesmo produto de novo.
2. **E0 continua 100% intocado** — e é pré-requisito de E3/E4 (não de E2).
3. **US-05/US-06 são o próximo valor visível** e não dependem de E0 para a parte de UI,
   só para os metadados ricos (CNPJ, loja).
4. Ordem sugerida, revisada (**28/11/2026**): **~~US-10~~ → ~~US-27/28/29~~
   (sprint 2) → E0 → (E1 ∥ E3) → E4 → E5.** A ordem anterior colocava US-05/US-06
   antes de E0; a revisão de 28/11 percebeu que a compra imutável e a base de
   preços dependem dos mesmos metadados de E0, então a fundação vem primeiro.
   Sequência detalhada e contratos em `Epicos/INDICE.md`.
5. **Desaprender vem antes de qualquer previsão.** A sprint 2 entregou a remoção por
   membros da sala e a continuação inclui tempo real. Contrato e decisões em
   `06-CONTRATO-SPRINT-2.md`.

## 5. Coordenação entre agentes (regra prática)

- Um arquivo, um dono por vez. Antes de editar, conferir `git status`.
- `docs/produto/` é território deste plano; código é do agente que está na sprint.
- `piloto-lora-local/` está **untracked** e não pertence a esta frente — não commitar.
- Gate de saída vale para quem commita: `npm run test`, `npm run lint`,
  `npx tsc -p tsconfig.app.json --noEmit`, e `npm run build` quando tocar CSS/import.
