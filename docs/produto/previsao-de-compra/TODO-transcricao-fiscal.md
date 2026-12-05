# Transcrição fiscal → linguagem de pessoa

> Registro da rodada de 04/12/2026 na branch `sprint/06-transcricao-fiscal`
> (PR #37). O corpus de medição é o piloto local (`piloto-lora-local/`, não
> versionado).

## Onde a transcrição roda

`formatarNomeFiscalParaLista` (`src/servicos/nfce/normalizarNomeDaNfce.ts`):

1. `converterItensDaNfce.ts:51` — nome de exibição do item importado (vai para a
   lista e para `notasFiscais[].itens`).
2. `converterItensDaNfce.ts:59` — chave de deduplicação da nota.
3. `chaveDoApelido.ts:15` — chave do apelido fiscal → planejado.
4. `compararPlanejadoComComprado.ts:37` — conferência planejado × comprado.
5. `tipoDoProdutoParaComparacao.ts:112` — tipo do produto (base da estimativa).

A expansão em si mora em `expandirAbreviacaoFiscal.ts` (dicionário único) e a
resolução de tipo em `tipoDoProdutoParaComparacao.ts`.

## Decisões desta rodada

- Escopo: **todo o corpus do piloto**, não só as 9 lacunas do treino.
- Uma descrição aceita **várias abreviações** em trechos que não se tocam;
  regras que cobrem o mesmo trecho ou se cruzam pela metade continuam
  devolvendo o nome intacto (trava do piloto preservada).
- `SAB`/`SBT` → **Sabonete**, exceto `SAB PO`/`SAB EM PO` (Sabão Em Pó) e
  `SAB LIQ` (Sabão Líquido).
- Gênero do `CONG`: mapa fechado por produto — frango, peixe, filé, peito,
  asa, hambúrguer, pão, empanado, nuggets, anel, steak, camarão, coração,
  queijo, legume, strogonoff → **Congelado**; o resto → **Congelada**.
  `BOV` → **Bovina**.
- Qualificadores (LIQ, GLIC, VDE, CG, FLOC, PARB, LAV, PCT, TRADICIONA,
  S/GLUTEN, S/CAPA, ZERO LACTO, CHOC SUICO) incluídos.
- Regras espelhadas em `piloto-lora-local/expandir_nome.py` (mesma seleção e
  mesma arbitragem), remedidas com `medir_trava.py`: **21/22** pares
  perfeitos — a única falha é `Massa Ditalia Pastel`, deliberadamente fora
  (expansão específica de marca, como o README do piloto já registrava).

## Cobertura medida

Corpus = todas as linhas válidas com `aceitar=1` de `base.tsv`,
`base-pares.tsv` e `teste-*.tsv` — **86 pares únicos**.

- Antes: **42 cobertos**.
- Depois: **85 cobertos**.
- Fora por decisão: `Massa Ditalia Pastel` → `Massa Ditalia Para Pastel`
  (marca; a trava genérica não inventa expansão de marca).

## O que entrou

- Produto/tipo: `Cr Dent`, `Feij (Pto)`, `Fgo (Resf/Caip)`, `Cerv`, `Iog`,
  `Mantg`, `Marg`, `Torr`, `Maion`, `Sard`, `Hid`, `Sh`, `Beb Lactea`,
  `Inset Aer`, `Lte Desn`, `Agua Sanit`, `Sab`/`Sbt`, `Sab Po`/`Sab Liq`,
  `Lava Loucas Liq`, `Achoc Liq`, `Choc Suico`, `Pao Forma`, `Coxao M`,
  `Coracao`, `Arroz Parb`, `Pao De Forma`.
- Qualificador: `Liq`, `Glic`, `Bov`, `Resf`, `Vde`, `Lav`, `Pct`,
  `Zero Lacto`, `P Pastel`, `S Gluten`, `S Capa`, `Tradiciona`, `Lar`,
  `Floc`, `Cong` (com gênero).
- Tipos novos para a estimativa: `torrada`, `maionese`, `hidratante`,
  `aveia`, `cobertura`, `salgadinho`; compostos `lava roupa`, `lava loucas`
  e `bebida lactea`.

## Critérios de aceite atendidos

- [x] Cada par do escopo virou caso de teste em
      `expandirAbreviacaoFiscal.test.ts`.
- [x] Rejeições cobertas: marca/variante/medida intocadas, palavra maior não
      expandida, nome já por extenso preservado.
- [x] Estimativa ponta a ponta: os novos pares recebem `tipo:` com teste em
      `useEstatisticasDePrecoDaSala` e `chaveToleranteDePreco`.
- [x] Nome persistido não é reescrito (a transcrição é só de leitura).

## Lacunas/dívidas registradas

- `Massa Ditalia Pastel` continua sem expansão (decisão de marca).
- `MAC FUJI` continua ambíguo e **não** vira `Macarrão` (mesma trava do
  sprint 06); só `Mac Ovos`/`Mac Paraf` etc. expandem.
- `MEIO ASA` usa `Congelado` por decisão do piloto; gramaticalmente "asa" é
  feminina, então o mapa carrega essa exceção de propósito.
- `normalizarNomeDaNfce` segue sem consumidor de produção (dívida fora do
  escopo desta rodada).
