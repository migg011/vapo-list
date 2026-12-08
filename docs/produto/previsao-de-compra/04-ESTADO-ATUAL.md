# Estado atual — previsão de compra (atualizado em 08/12/2026)

> Leitura do código e do histórico, não do plano. Base: `git log 25b51ab..HEAD`.
> Serve para o backlog não pedir de novo o que já foi feito — e para achar o que ficou pela metade.
>
> **Atualização de 08/12/2026:** além de E0, E1, E3 e E4, as sprints 06/07 fecharam a
> transcrição fiscal (expansões de abreviação + reprocessamento dos nomes já gravados).
> O único épico aberto é o **E5** (ciclo da lista). A tabela da §2 reflete o código de
> hoje; a §4 registra a sequência e as pendências operacionais.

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
| US-01 CNPJ/UF pela chave de acesso | ✅ entregue no E0-1 (`nfce/chaveDeAcesso.ts`), inclusive CNPJ alfanumérico |
| US-02 metadados da nota no Firestore | ✅ entregue no E0-2: loja, data, CNPJ/UF, total e contagem em `historico/{AAAA-MM}/notasFiscais[]` |
| US-05 Compra imutável na UI | ✅ entregue no E1-1/E1-3: `CompraImutavel` dentro do `ModalDeDetalheDoMes`, navegável nota a nota |
| US-06 aba de metadados | ✅ entregue no E1-2: abas **Metadados / Compra / Conferência** no `ModalDeDetalheDoMes` |
| US-14..US-18 base de preços | ✅ entregue no E3 (`analises/estatisticaDePreco.ts`, mediana 90d, cascata de escopo, cache) |
| US-19..US-23 estimativa | ✅ entregue no E4; o card `TotalEstimadoLista` foi removido na extensão de 03/12 e o preço estimado passou para a própria linha do item e para o Projetado (`calcularProjetadoComEstimativa`, só exibição) |
| US-07 navegação nota a nota | ✅ entregue no E1-3: cada nota do mês abre o `ModalDeDetalheDoMes` com as abas Metadados / Compra / Conferência |
| US-08 várias notas somadas no mês | ✅ entregue no E1-4: `totalSpent` e `totalProjected` somam o total de cada nota sobre o que o mês já tinha |
| US-09 trazer itens para a lista | ✅ entregue no E1-5 (`servicos/compras/trazerItensParaLista.ts` + `useTrazerItensParaLista`), preservando quantidade fracionária e preço da compra |
| Sprint 06 — expansões revisadas | ✅ entregue: dicionário de abreviação fiscal com âncora de posição; piloto LoRA encerrado sem entrar no runtime |
| Sprint 07 — transcrição fiscal | ✅ código entregue (dicionário ampliado + `transcreverNomeGravado` + `scripts/migracao/reprocessarNomes.ts`); o `--apply` em produção segue pendente de autorização e backup |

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
2. **E0, E1, E3 e E4 estão fechados** (28/11–04/12/2026): metadados da nota, compra
   imutável, base de preços e estimativa na lista. O próximo valor do plano é o **E5**
   (repetir a lista, limpar para o próximo mês e fechar o mês existente).
3. A sequência sugerida de 28/11 (**~~US-10~~ → ~~US-27/28/29~~ → E0 → (E1 ∥ E3) →
   E4 → E5**) foi cumprida até E4; histórias e contratos do E5 em
   `Epicos/E5/README.md`.
4. **Sprints 06/07 (04–08/12/2026):** a transcrição fiscal passou a expandir
   abreviações em todo o corpus do piloto e o script
   `scripts/migracao/reprocessarNomes.ts` sabe reescrever nomes já gravados (somente
   nomes; nenhum campo financeiro). **Pendência operacional:** o `--apply` do
   reprocessamento (121 nomes em 3 salas) e a migração de schema continuam
   dependendo de backup manual + autorização no ato (`TODO-pendencias-sistema.md`).
5. **Desaprender vem antes de qualquer previsão.** A sprint 2 entregou a remoção por
   membros da sala e a continuação inclui tempo real. Contrato e decisões em
   `06-CONTRATO-SPRINT-2.md`.

## 5. Coordenação entre agentes (regra prática)

- Um arquivo, um dono por vez. Antes de editar, conferir `git status`.
- `docs/produto/` é território deste plano; código é do agente que está na sprint.
- `piloto-lora-local/` está **untracked** e não pertence a esta frente — não commitar.
- Gate de saída vale para quem commita: `npm run test`, `npm run lint`,
  `npx tsc -p tsconfig.app.json --noEmit`, e `npm run build` quando tocar CSS/import.
