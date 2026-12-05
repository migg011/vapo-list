import { formatarNomeFiscalParaLista } from "./normalizarNomeDaNfce";

/** Tokeniza para comparar nomes sem acento, caixa, pontuação ou número colado. */
function tokenizar(nome: string): string[] {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

/**
 * Verdadeiro quando a palavra atual é uma contração da transcrita — as letras
 * aparecem na mesma ordem (`Pto` dentro de `Preto`, `Glic` dentro de
 * `Glicerinado`). É o que separa uma abreviação de um nome escolhido.
 */
function ehContracao(palavraAtual: string, palavraTranscrita: string): boolean {
  let posicao = 0;
  for (const letra of palavraTranscrita) {
    if (letra === palavraAtual[posicao]) posicao++;
    if (posicao === palavraAtual.length) return true;
  }
  return posicao === palavraAtual.length;
}

/**
 * Verdadeiro quando o nome atual é uma versão parcial do transcrito: cada
 * palavra dele é uma contração da palavra correspondente e ao menos uma foi
 * expandida. Palavras novas do transcrito (conectores como "de") são puladas.
 * É assim que reconhecemos uma transcrição antiga/incompleta sem confundi-la
 * com um nome que o usuário escolheu.
 */
function ehTranscricaoParcial(atual: string[], transcrito: string[]): boolean {
  if (atual.length === 0 || atual.length > transcrito.length) return false;

  let indiceAtual = 0;
  let expandiu = false;

  for (let indiceTranscrito = 0; indiceTranscrito < transcrito.length; indiceTranscrito++) {
    const palavraAtual = atual[indiceAtual];
    const palavraTranscrita = transcrito[indiceTranscrito];
    if (!palavraAtual || !ehContracao(palavraAtual, palavraTranscrita)) continue;

    if (palavraTranscrita.length > palavraAtual.length) expandiu = true;
    indiceAtual++;
    if (indiceAtual === atual.length) break;
  }

  return indiceAtual === atual.length && expandiu;
}

/**
 * Decide se um nome já persistido deve ser reescrito com a transcrição atual.
 *
 * A transcrição roda na importação, mas salas antigas guardaram o nome fiscal
 * abreviado (ou uma transcrição de uma versão anterior do dicionário). Este
 * reprocessamento é a única exceção autorizada à regra de "nome fiscal
 * congelado": ele só age enquanto o nome guardado é uma versão parcial do
 * nome fiscal transcrito.
 *
 * Um nome que o usuário renomeou é preservado — mesmo que exista um nome
 * bruto fiscal no documento, o nome atual não é um prefixo dele.
 *
 * @param nomeAtual Nome guardado no documento.
 * @param nomeBruto Descrição fiscal original (`rawName`), quando existir.
 * @returns O nome transcrito ou `null` quando nada deve mudar.
 */
export function transcreverNomeGravado(
  nomeAtual: string,
  nomeBruto?: string,
): string | null {
  if (typeof nomeAtual !== "string" || nomeAtual.trim().length === 0) {
    return null;
  }

  const base =
    typeof nomeBruto === "string" && nomeBruto.trim().length > 0
      ? nomeBruto
      : nomeAtual;
  const transcrito = formatarNomeFiscalParaLista(base);

  if (!transcrito || transcrito === nomeAtual) {
    return null;
  }

  return ehTranscricaoParcial(tokenizar(nomeAtual), tokenizar(transcrito))
    ? transcrito
    : null;
}
