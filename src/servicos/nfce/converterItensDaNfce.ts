import { categorizarParaId } from "../categorizacao/categorizador";
import { validarItemFinanceiro } from "@/utilitarios/validacao/nomeDoItem";
import { inferirValoresFinanceiros } from "@/servicos/financeiro/invariantes";
import type { ProdutoDaNfce } from "./tipos";
import type { ItemAnalisado } from "@/biblioteca/analisarListaDeCompras";
import { deduplicarPorChave, removerHtml } from "./utilitarios";
import { chaveDeDeduplicacaoDaNfce } from "./normalizarNomeDaNfce";
import { sanitizarNomeDeProduto } from "@/servicos/ean/sanitizacaoDeNome";
import { extrairEan } from "@/servicos/ean/extracao";
import { funcionalidadeEstaAtiva } from "../semantico/bandeirasDeFuncionalidade";
import { normalizarNomeDeProduto } from "../semantico/normalizador";
import { buscarSemantica, registrarAPartirDoBruto } from "../semantico/dicionario";

import { registrarMetricaSemantica } from "../semantico/metricas";
import { ROTULO_POR_ID_DE_CATEGORIA, CATEGORIA_DE_RESERVA } from "@/constantes/categorias";
import { atualizarOuInserirEntrada } from "../semantico/dicionario";
import { salvarMapeamentoDeProduto } from "../semantico/mapeamentosDeProduto";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { ProdutoNormalizado } from "../semantico/normalizador";
import type { ResultadoDaBuscaSemantica } from "../semantico/tipos";

function sanitizarNomeBruto(nomeBruto: string): string {
  return removerHtml(nomeBruto)
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function montarPrecosBrutos(precoUnitario: unknown, precoTotal: unknown): number[] {
  const precos: number[] = [];
  if (typeof precoUnitario === "number" && Number.isFinite(precoUnitario)) {
    precos.push(precoUnitario);
  }
  if (
    precoTotal !== undefined &&
    precoTotal !== null &&
    typeof precoTotal === "number" &&
    Number.isFinite(precoTotal)
  ) {
    precos.push(precoTotal);
  }
  return precos;
}

export async function converterItensDaNfce(items: ProdutoDaNfce[]): Promise<ItemAnalisado[]> {
  const normalizados = items.map((item) => ({
    ...item,
    rawName: sanitizarNomeBruto(item.name),
    name: sanitizarNomeDeProduto(item.name),
  }));

  const itensValidos = normalizados.filter(
    (item) => item.name.length >= 2
  );

  const semDuplicatas = deduplicarPorChave(itensValidos, (item) =>
    chaveDeDeduplicacaoDaNfce(item.name)
  );

  const usarSemantico = funcionalidadeEstaAtiva("HABILITAR_PIPELINE_SEMANTICO");

  async function registrarMapeamentoDeEan(ean: string, nomeDoProduto: string): Promise<void> {
    try {
      const busca = await buscarSemantica(nomeDoProduto);
      if (busca.acerto && busca.entrada) {
        if (!busca.entrada.eans) busca.entrada.eans = [];
        if (!busca.entrada.eans.includes(ean)) {
          busca.entrada.eans = [...busca.entrada.eans, ean];
          atualizarOuInserirEntrada(busca.entrada);
        }
      }
    } catch (erro) {
      // O registro do EAN é enriquecimento: a conversão da nota continua.
      registrarMetricaSemantica("pipeline:ean:erro");
      registrarDegradacao({
        modulo: "Nfce",
        mensagem: "Falha ao registrar o mapeamento de EAN; a conversão da nota continua.",
        causa: erro,
      });
    }
  }

  const resultado: ItemAnalisado[] = [];

  // Mesma porta do laço de escrita (preço negativo desconta/taxa passa
  // direto sem semântico). Extraída para criançagem única — o classificador
  // da pré-leitura e o laço usam a MESMA expressão.
  function casouPrecoNegativo(prod: ProdutoDaNfce & { rawName: string }): boolean {
    return (
      (prod.price !== undefined && prod.price !== null && Number.isFinite(prod.price) && prod.price < 0) ||
      (prod.totalPrice !== undefined && prod.totalPrice !== null && Number.isFinite(prod.totalPrice) && prod.totalPrice < 0 &&
       (prod.price === undefined || prod.price === null))
    );
  }

  // ── Pré-leitura em paralelo ─────────────────────────────────────────────
  // Cada item paga 2–3 idas de REDE em SÉRIE (mapeamento de produto +
  // busca semântica). As leituras são PUREVAS (obterMapeamentoDeProduto,
  // buscarSemantica: L1 + getDoc) e saem em Promise.all ENTRE itens;
  // as ESCRITAS (dicionário, mapeamento) continuam no laço serial, na
  // mesma ordem. Divergência aceita (aprovada na rodada): itens com o
  // MESMO nome canônico dentro da própria nota podem reportar métrica
  // diferente de "ausência registrada", porque o pré-promote do L1
  // acontece antes do laço de escrita.
  interface PreLeituraSemantica {
    normalizado: ProdutoNormalizado | null;
    busca: ResultadoDaBuscaSemantica;
  }

  const preLeituras: Array<PreLeituraSemantica | undefined> = await Promise.all(
    semDuplicatas.map(async (item): Promise<PreLeituraSemantica | undefined> => {
      if (!usarSemantico) return undefined;
      if (casouPrecoNegativo(item as ProdutoDaNfce & { rawName: string })) return undefined;
      if (!validarItemFinanceiro(item.price ?? undefined, item.qty).valid) return undefined;

      const normalizado = await normalizarNomeDeProduto(item.name).catch((erro: unknown) => {
        registrarMetricaSemantica("pipeline:normalizar:erro");
        registrarDegradacao({
          modulo: "Nfce",
          mensagem: "Falha ao normalizar o nome do produto; o item segue com o nome original.",
          causa: erro,
        });
        return null;
      });

      const nomeCanonico = normalizado && normalizado.nomeCanonico ? normalizado.nomeCanonico : item.name;
      const busca = await buscarSemantica(nomeCanonico).catch((erro: unknown): ResultadoDaBuscaSemantica => {
        // A busca semântica é enriquecimento: a conversão da nota continua.
        registrarDegradacao({
          modulo: "Nfce",
          mensagem: "Falha ao buscar no dicionário semântico; o item segue sem enriquecimento.",
          causa: erro,
        });
        return { acerto: false, entrada: undefined, fingerprint: "" };
      });

      return { normalizado, busca };
    }),
  );

  semDuplicatas.forEach((item, indice) => {
    const nomeBruto = (item as ProdutoDaNfce & { rawName: string }).rawName;
    const ean = extrairEan(nomeBruto);
    const preLeitura = preLeituras[indice];

    // Com pré-leitura, o EAN é anexado à MESMA entrada canônica logo abaixo
    // (`busca.entrada`): refazer a busca aqui custava uma leitura de rede por
    // item com EAN e não trazia entrada nova. O registro autônomo fica para os
    // itens que a pré-leitura pulou (preço negativo, inválido ou pipeline
    // semântico desligado), preservando o comportamento deles.
    if (ean && !preLeitura) {
      registrarMapeamentoDeEan(ean, item.name);
    }

    // Preços negativos (descontos, impostos, taxas de serviço): passam direto
    // sem validação, para que contribuam corretamente com o total da nota.
    if (casouPrecoNegativo(item as ProdutoDaNfce & { rawName: string })) {
      const precoEfetivo = item.price ?? item.totalPrice!;
      const idDaCategoria = categorizarParaId(item.name);
      resultado.push({
        name: item.name,
        rawName: nomeBruto,
        qty: 1,
        price: precoEfetivo,
        totalPrice: precoEfetivo,
        rawPrices: [precoEfetivo],
        categoryId: idDaCategoria,
      });
      return;
    }

    const validacao = validarItemFinanceiro(
      item.price ?? undefined,
      item.qty
    );
    if (!validacao.valid) return;

    const precosBrutos = montarPrecosBrutos(item.price, item.totalPrice);

    const inferido = inferirValoresFinanceiros({
      name: item.name,
      qty: validacao.qty,
      rawPrices: precosBrutos,
      price: validacao.price ?? undefined,
      preferirInferenciaDeTotal: true,
    });

    const idDaCategoria = categorizarParaId(item.name);

    let nomeCanonico = item.name;
    let nomeDeExibicao = item.name;
    let idDaCategoriaResolvido = idDaCategoria;
    let rotuloDaCategoriaResolvido = ROTULO_POR_ID_DE_CATEGORIA.get(idDaCategoria) ?? CATEGORIA_DE_RESERVA;
    let semantico: ItemAnalisado["semantic"] | undefined = undefined;

    if (preLeitura) {
      const { normalizado, busca } = preLeitura;

      if (normalizado && normalizado.nomeCanonico) {
        nomeCanonico = normalizado.nomeCanonico;
        // Exibição separa número da unidade e a minúscula ("5 kg");
        // o canonical permanece compacto ("5kg") para o fingerprint estável.
        nomeDeExibicao = sanitizarNomeDeProduto(nomeCanonico);
        if (normalizado.categoryId) {
          idDaCategoriaResolvido = normalizado.categoryId;
          rotuloDaCategoriaResolvido = normalizado.categoryLabel ?? rotuloDaCategoriaResolvido;
        }
      }

      if (busca.acerto && busca.entrada) {
        if (ean && (!busca.entrada.eans || !busca.entrada.eans.includes(ean))) {
          if (!busca.entrada.eans) busca.entrada.eans = [];
          busca.entrada.eans = [...busca.entrada.eans, ean];
          atualizarOuInserirEntrada(busca.entrada);
        }
        registrarMetricaSemantica("pipeline:acerto", { fingerprint: busca.fingerprint });
      } else {
        const rotuloDaCategoria = ROTULO_POR_ID_DE_CATEGORIA.get(idDaCategoria) ?? CATEGORIA_DE_RESERVA;
        const entrada = registrarAPartirDoBruto(nomeCanonico, idDaCategoria, rotuloDaCategoria, "heuristic", false);
        if (ean) {
          if (!entrada.eans) entrada.eans = [];
          if (!entrada.eans.includes(ean)) {
            entrada.eans = [...entrada.eans, ean];
            atualizarOuInserirEntrada(entrada);
          }
        }
        registrarMetricaSemantica("pipeline:ausencia:registrada", { fingerprint: busca.fingerprint });
      }

      // Persistir mapeamento rawName → displayName + category no product_mappings
      // para que normalizedName() encontre cache completo no próximo processamento
      if (nomeDeExibicao && nomeDeExibicao !== item.name) {
        salvarMapeamentoDeProduto({
          nomeBruto: item.name,
          nomeDeExibicao,
          idDaCategoria: idDaCategoriaResolvido,
          rotuloDaCategoria: rotuloDaCategoriaResolvido,
        }).catch((erro: unknown) => {
          // O mapeamento é enriquecimento: a conversão da nota continua.
          registrarDegradacao({
            modulo: "Nfce",
            mensagem: "Falha ao salvar o mapeamento do produto; a conversão da nota continua.",
            causa: erro,
          });
        });
      }

      semantico = {
        canonicalFingerprint: "",
        canonicalName: nomeCanonico,
        displayName: nomeDeExibicao,
        categoryLabel: rotuloDaCategoriaResolvido,
        source: "heuristic",
        normalizerVersion: "1.0.0",
      };
    }

    resultado.push({
      name: nomeDeExibicao !== item.name ? nomeDeExibicao : item.name,
      rawName: nomeBruto,
      qty: inferido.quantidade,
      price: inferido.precoUnitario ?? validacao.price ?? undefined,
      totalPrice: inferido.totalPrice ?? undefined,
      rawPrices: precosBrutos,
      financialConfidence: inferido.confianca ?? undefined,
      financialIntegrity: inferido.corrigido
        ? {
            corrected: true,
            reason: inferido.motivo ?? "OK",
            originalUnitPrice: item.price,
            originalTotalPrice: item.totalPrice,
            invariantApplied: inferido.invarianteAplicada,
          }
        : undefined,
      categoryId: idDaCategoriaResolvido,
      semantic: semantico,
    });
  });

  return resultado;
}
