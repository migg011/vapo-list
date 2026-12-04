import { gerarFingerprint } from "@/servicos/semantico/fingerprint";
import { obterTipoDoProdutoParaComparacao } from "./tipoDoProdutoParaComparacao";

/**
 * Chaves de preço tolerantes.
 *
 * A estatística exata (E3) casa o fingerprint completo — marca, variante e
 * volume. Isso é preciso, mas deixa de fora o item planejado que a casa escreve
 * com outro nome ("Arroz" × "ARROZ TIPO 1 5KG"). As chaves abaixo existem só
 * como degrau de fallback da estimativa: nunca substituem a chave exata.
 *
 * `tipo:` usa o mesmo vocabulário já usado na conferência da compra
 * (`obterTipoDoProdutoParaComparacao`) e por isso não mistura produtos que o
 * domínio distingue (leite × leite condensado, por exemplo).
 *
 * `produto:` é o produto do fingerprint sem marca/variante/volume. O primeiro
 * token só entra quando não existe tipo conhecido — com tipo, ele poluiria o
 * grupo (o primeiro token de "leite condensado" é "leite").
 */
export const PREFIXO_DA_CHAVE_DE_TIPO = "tipo:";
export const PREFIXO_DA_CHAVE_DE_PRODUTO = "produto:";

export function chavesTolerantesDoProduto(nome: string): string[] {
  const chaves: string[] = [];
  const tipo = obterTipoDoProdutoParaComparacao(nome);
  if (tipo) chaves.push(`${PREFIXO_DA_CHAVE_DE_TIPO}${tipo}`);

  const produto = gerarFingerprint(nome).produto.trim();
  if (produto) {
    chaves.push(`${PREFIXO_DA_CHAVE_DE_PRODUTO}${produto}`);
    if (!tipo) {
      const primeiroToken = produto.split(" ")[0];
      if (primeiroToken && primeiroToken !== produto) {
        chaves.push(`${PREFIXO_DA_CHAVE_DE_PRODUTO}${primeiroToken}`);
      }
    }
  }

  return [...new Set(chaves)];
}
