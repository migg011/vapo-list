import { gerarFingerprint, gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import { gerarPrefixoDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import type { RegistroDoHistorico } from "@/tipos";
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

/**
 * Lê o histórico da sala e monta as observações de preço.
 *
 * Cada item congelado do mês é ligado à sua nota pelo prefixo determinístico do
 * id (`nfce-{chave}-L{índice}`), que é como a ingestão da NFC-e identifica a
 * linha. Item sem nota correspondente não entra: sem loja e data a observação
 * seria inventada.
 */
export function extrairObservacoesDePreco(
  historico: readonly RegistroDoHistorico[],
): ObservacaoDePreco[] {
  const observacoes: ObservacaoDePreco[] = [];
  for (const registro of historico) {
    for (const nota of registro.notasFiscais ?? []) {
      const prefixo = gerarPrefixoDeItemDaNfce(nota.chaveDeAcesso);
      const data = dataDaNota(registro, nota.dataDeEmissao);
      for (const item of registro.items) {
        if (!item.id.startsWith(prefixo)) continue;
        if (typeof item.price !== "number" || !Number.isFinite(item.price) || item.price <= 0) continue;
        const volume = volumeDoNomeDoProduto(item.name);
        observacoes.push({
          produtoChave: gerarFingerprintComoTexto(item.name),
          nomeProduto: item.name,
          categoriaId: item.categoryId,
          valorUnitario: item.price,
          ...(volume ? { volume } : {}),
          data,
          cnpj: nota.cnpj ?? "",
          storeName: nota.nomeDaLoja ?? "",
        });
      }
    }
  }
  return observacoes;
}
