# Descoberta — o que é real, o que é ilusão e o que é armadilha

> Verificado no código em 25/11/2026. Toda afirmação aqui tem arquivo de referência.

## 1. Inventário: o que já existe

| Capacidade | Onde está | Estado |
|---|---|---|
| Escanear QR + consultar SEFAZ | `componentes/ScannerDeNfce`, `servicos/nfce/consultaDaNfce.ts`, `api/lookup-nfce.ts` | ✅ pronto |
| Parser da nota (linhas, preço, total) | `servicos/nfce/analisarHtmlDaNfce.ts` | ✅ pronto |
| Nome fiscal → nome de lista | `servicos/nfce/normalizarNomeDaNfce.ts` | ✅ pronto |
| Identidade canônica (marca/produto/variante/volume) | `servicos/semantico/fingerprint.ts` + `normalizador.ts` | ✅ pronto |
| Deduplicação da nota por chave de acesso | `servicos/nfce/registro.ts` | ✅ (ver lacuna L4) |
| Reconciliação nota × lista (fingerprint → dedupKey → fuzzy) | `servicos/nfce/reconciliarListaComNfce.ts` | ✅ pronto |
| Comparação planejado × comprado com estados | `servicos/analises/compararPlanejadoComComprado.ts` | ✅ pronto |
| Vínculo manual "A conferir" → "confirmado" | `servicos/analises/correspondenciasDaCompra.ts` | ✅ pronto |
| Histórico do mês imutável com notas | `servicos/nfce/historicoDaNota.ts`, `persistencia/comprasPreservadas.ts` | ✅ pronto |
| Data de emissão derivada da chave de acesso | `servicos/nfce/registro.ts` (`dataDeEmissaoPelaChaveDeAcesso`) | ✅ pronto |
| Relatório / exportação | `servicos/analises/exportacao.ts`, `RelatorioFinanceiro` | ✅ pronto |

**Conclusão:** ~70% da fundação já existe. O trabalho não é construir do zero — é
**separar as camadas** e **derivar preço/loja dos dados que já estão guardados**.

## 2. Lacunas reais (o que falta de verdade)

### L1 — A nota polui a lista planejada
`reconciliarListaComNfce` devolve `impulses` e o orquestrador chama `adicionarItensDeImpulso`,
que **cria itens novos na lista viva**. Um item da nota que não casou com o planejado
(`"BISC CHOC 180G"`) passa a conviver com `"biscoito"` na lista do usuário.
**Correção:** a ingestão para de escrever na lista viva; cria a Compra no histórico do mês.
A ação de "trazer para a lista" passa a ser explícita (e opcional).

### L2 — Identidade do produto não aprende
O casamento tem três níveis (`fingerprint` exato → chave deduplicada → fuzzy por tokens) e
**nenhum persiste o resultado**. Toda semana o app erra o mesmo `biscoito` × `BISC CHOC`.
**Correção:** tabela de apelidos por sala (produto da lista ↔ produto fiscal), alimentada
(a) pela conferência manual já existente e (b) pelo acerto automático de alta confiança.
Aprende uma vez por casa, não por compra.

### L3 — Loja não tem identidade confiável
Hoje só existe `storeName` (string extraída do HTML, frágil) e ela **não chega ao histórico**.
**Correção:** derivar o **CNPJ da própria chave de acesso** (dígitos 7–20 da chave de 44),
como já se faz com a data. Identidade determinística, offline, imune a variação de nome
(`SUPERMERCADO XYZ LTDA` × `MERCADO XYZ`). `storeName` passa a ser rótulo de exibição.
Também dá para expor a UF (dígitos 1–2) como "local".

### L4 — Metadados moram em localStorage (não sincronizam)
`servicos/nfce/registro.ts` guarda `DocumentoDaNfce` (storeName, purchaseDate, totalValue,
itemCount) em **localStorage**. Isso é volátil por navegador: a "aba de metadados da nota"
nasceria vazia em outro dispositivo.
**Correção:** os metadados passam a viajar com a nota dentro do registro do mês
(`notasFiscais[]` no Firestore), com o localStorage virando apenas cache do
anti-duplicata.

### L5 — Não existe estatística de preço
Não há média, mediana, nem preço por unidade normalizado (R$/kg, R$/L). Sem isso não há
estimativa — só soma de coisas compradas.
**Correção:** serviço puro de estatística sobre as notas do histórico (janela recente,
mediana, faixa, contagem, data da última) + normalização por volume quando o fingerprint
trouxer `volume`.

## 3. Armadilhas (onde a ideia morre se for ingênua)

1. **Falso positivo é pior que ausência de match.** Casar errado `"sabão"` com `"sabonete"`
   contamina o preço e a conferência para sempre. Política: casar só com confiança alta;
   na dúvida, estados `conferir`/`semCorrespondencia` (já existem).
2. **Média é estatística ruim** para preço (uma promoção de 50% arrasta o número).
   Mediana de janela recente, com último preço como desempate.
3. **Estimativa sem contexto destrói confiança.** Sempre rotular loja, amostra e data.
4. **Escala de leitura.** O histórico é lido mês a mês; montar a base de preços "ao vivo"
   a cada abertura da lista custa caro. Decidir entre (a) agregado materializado por sala
   ou (b) leitura sob demanda com cache — ver pergunta Q9.
5. **Migração de schema.** Qualquer campo novo persistido entra na janela do §14 do
   AGENTS.md: app grava nome novo / lê os dois, rules aceitando os dois, script de
   migração. Não é "só adicionar um campo".
6. **Privacidade do local.** Guardar "onde você comprou" é dado sensível dentro da sala.
   Não sai da sala, não entra em relatório compartilhado, não vai para IA externa.

## 4. Perguntas abertas (com recomendação)

| # | Pergunta | Recomendação |
|---|---|---|
| Q1 | Estimativa **por item** ou **só o total** da lista? | Começar pelo **total da lista** (uma linha, alto valor, baixo risco) e depois por item |
| Q2 | Média, mediana ou último preço? | **Mediana** da janela de 90 dias; se só houver 1 compra, **último preço** |
| Q3 | Escopo: mesma loja → todas as lojas → categoria? | Essa hierarquia, sempre dizendo qual nível foi usado |
| Q4 | Item da nota sem correspondência: o que acontece? | Fica **só na Compra** (imutável). Nunca vira item da lista sozinho |
| Q5 | Depois de escanear, a lista planejada continua viva? | **Sim**, intacta. O usuário decide "repetir a lista" ou "limpar" no próximo ciclo |
| Q6 | Aba de metadados: por mês ou "livro de notas" global? | **Dentro do histórico do mês** (como você propôs), com nota = 1 unidade navegável |
| Q7 | Várias notas no mesmo mês? | **Sim**, `notasFiscais[]` já é lista |
| Q8 | A estimativa inclui "quanto já gastei no mês"? | Fase seguinte (orçamento), não nesta frente |
| Q9 | Base de preços: agregado materializado ou derivado? | **Derivado com cache em memória** primeiro; materializar só se medir custo real |
| Q10 | Unidade: comparar 500g com 1kg? | Só quando o fingerprint tiver `volume` dos dois lados; senão, comparar só embalagem idêntica |
| Q11 | Apelido aprendido vale para a sala ou para o usuário? | **Sala** (a casa aprende junta), não por pessoa |
| Q12 | Podemos apagar `adicionarItensDeImpulso`? | Não apagar: ele vira a ponte "trazer da compra para a lista" (ação explícita) |
| Q13 | **Como o app sabe em qual mercado o usuário vai comprar?** | Três rotas: (a) assumir a última loja; (b) seletor opcional "vou comprar no…"; (c) mostrar a média geral com botão "ajustar por mercado". Recomendação: (c) + (a) como padrão; nunca obrigar escolha |
| Q14 | A estimativa usa o **total** da nota anterior ou a soma dos itens? | Soma dos itens casados; o total da nota inclui desconto/frete e distorce a projeção |
