import { gerarFingerprint, gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import { gerarPrefixoDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import type { ItemDoHistorico, NotaFiscalDoHistorico, RegistroDoHistorico } from "@/tipos";
import type { ObservacaoDePreco, UnidadeDeMedida, VolumeDoProduto } from "./estatisticaDePreco";

const VOLUME_NO_NOME = /^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|un)$/i;

/** Converte o volume textual do fingerprint ("5kg", "500ml") em volume numérico. */
export function volumeDoNomeDoProduto(nome: string): VolumeDoProduto | undefined {
  const texto = gerarFingerprint(nome).volume;
  if (!texto) return undefined;
  const partes = VOLUME_NO_NOME.exec(texto);
  if (!partes) return undefined;
  const valor = Number(partes[1].replace(",", "."));
  if (!Number.isFinite(valor) || valor <= 0) return undefined;
  return { valor, unidade: partes[2].toLowerCase() as UnidadeDeMedida };
}

function dataDaNota(registro: RegistroDoHistorico, dataDeEmissao?: string): string {
  if (dataDeEmissao && /^\d{4}-\d{2}-\d{2}$/.test(dataDeEmissao)) return dataDeEmissao;
  return `${registro.id}-01`;
}

interface ContextoDaNota {
  data: string;
  cnpj: string;
  storeName: string;
}

function montarObservacaoDoItem(
  item: ItemDoHistorico,
  contexto: ContextoDaNota,
): ObservacaoDePreco | null {
  if (typeof item.price !== "number" || !Number.isFinite(item.price) || item.price <= 0) {
    return null;
  }
  const volume = volumeDoNomeDoProduto(item.name);
  return {
    produtoChave: gerarFingerprintComoTexto(item.name),
    nomeProduto: item.name,
    categoriaId: item.categoryId,
    valorUnitario: item.price,
    ...(volume ? { volume } : {}),
    data: contexto.data,
    cnpj: contexto.cnpj,
    storeName: contexto.storeName,
  };
}

/**
 * Notas antigas (anteriores ao E1-1) não guardam `itens`; nelas a linha fiscal
 * só é identificável pelo prefixo determinístico do id (`nfce-{chave}-L{índice}`).
 */
function itensDaNotaPorId(
  registro: RegistroDoHistorico,
  chaveDeAcesso: string,
): ItemDoHistorico[] {
  const prefixo = gerarPrefixoDeItemDaNfce(chaveDeAcesso);
  return registro.items.filter((item) => item.id.startsWith(prefixo));
}

function itensDaNota(
  registro: RegistroDoHistorico,
  nota: NotaFiscalDoHistorico,
): ItemDoHistorico[] {
  // `notasFiscais[].itens` é a fonte completa (todas as linhas fiscais, mesmo
  // as que nunca entraram na lista). Havendo `itens`, o caminho por prefixo não
  // roda — seria a mesma linha contada duas vezes.
  if (nota.itens && nota.itens.length > 0) return nota.itens;
  return itensDaNotaPorId(registro, nota.chaveDeAcesso);
}

/**
 * CNPJ da loja da nota mais recente do histórico (decisão Sprint 12: a
 * estimativa prioriza a última loja visitada, com a cascata de escopo
 * cuidando do fallback quando ela não tem base do produto). Nota sem CNPJ
 * não conta — é a loja dela que não dá para identificar.
 */
export function cnpjDaLojaMaisRecente(
  historico: readonly RegistroDoHistorico[],
): string | undefined {
  let maisRecente: { data: string; cnpj: string } | undefined;
  for (const registro of historico) {
    for (const nota of registro.notasFiscais ?? []) {
      const cnpj = nota.cnpj?.trim();
      if (!cnpj) continue;
      const data = dataDaNota(registro, nota.dataDeEmissao);
      if (!maisRecente || data >= maisRecente.data) {
        maisRecente = { data, cnpj };
      }
    }
  }
  return maisRecente?.cnpj;
}

/**
 * Lê o histórico da sala e monta as observações de preço.
 *
 * Cada nota contribui com as suas linhas fiscais completas. O item traz loja,
 * data e CNPJ da nota; sem esses metadados a observação seria inventada.
 */
export function extrairObservacoesDePreco(
  historico: readonly RegistroDoHistorico[],
): ObservacaoDePreco[] {
  const observacoes: ObservacaoDePreco[] = [];
  for (const registro of historico) {
    for (const nota of registro.notasFiscais ?? []) {
      const contexto: ContextoDaNota = {
        data: dataDaNota(registro, nota.dataDeEmissao),
        cnpj: nota.cnpj ?? "",
        storeName: nota.nomeDaLoja ?? "",
      };
      for (const item of itensDaNota(registro, nota)) {
        const observacao = montarObservacaoDoItem(item, contexto);
        if (observacao) observacoes.push(observacao);
      }
    }
  }
  return observacoes;
}
