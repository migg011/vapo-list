import jsQR from "jsqr";
import { realcarContrasteDoQr } from "./contrasteDoQr";
import { ErroDeValidacao } from "@/servicos/erros/erros";

const LADO_MAXIMO_DA_IMAGEM = 1600;

/**
 * Decodifica QR a partir dos pixels de uma imagem já desenhada em canvas.
 * Tenta a imagem crua e depois a versão com contraste realçado (foto de
 * cupom térmico costuma vir lavada). Pura o bastante para teste com pixels.
 */
export function decodificarQrDePixels(
  pixels: Uint8ClampedArray,
  largura: number,
  altura: number,
): string | null {
  const direto = jsQR(pixels, largura, altura, { inversionAttempts: "attemptBoth" });
  if (direto?.data) return direto.data;

  const realcados = new Uint8ClampedArray(pixels);
  realcarContrasteDoQr(realcados);
  const comContraste = jsQR(realcados, largura, altura, { inversionAttempts: "attemptBoth" });
  return comContraste?.data ?? null;
}

/**
 * Lê o QR Code de uma foto/imagem da galeria (print da nota, foto do cupom).
 * Cobre o caso em que a câmera ao vivo não foca: reflexo, papel amassado,
 * QR pequeno demais na tela.
 */
export async function lerQrDeArquivo(arquivo: File): Promise<string> {
  if (!arquivo.type.startsWith("image/")) {
    throw new ErroDeValidacao("O arquivo escolhido não é uma imagem.");
  }

  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = await carregarImagem(url);
    const escala = Math.min(1, LADO_MAXIMO_DA_IMAGEM / Math.max(imagem.naturalWidth, imagem.naturalHeight));
    const largura = Math.max(1, Math.round(imagem.naturalWidth * escala));
    const altura = Math.max(1, Math.round(imagem.naturalHeight * escala));

    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    const contexto = canvas.getContext("2d", { willReadFrequently: true });
    if (!contexto) {
      throw new ErroDeValidacao("Não foi possível abrir a imagem para leitura.");
    }
    contexto.drawImage(imagem, 0, 0, largura, altura);
    const pixels = contexto.getImageData(0, 0, largura, altura);

    const conteudo = decodificarQrDePixels(pixels.data, largura, altura);
    if (!conteudo) {
      throw new ErroDeValidacao("Nenhum QR Code encontrado nesta imagem. Tente uma foto mais nítida e próxima.");
    }
    return conteudo;
  } catch (erro) {
    if (erro instanceof ErroDeValidacao) throw erro;
    throw new ErroDeValidacao("Não foi possível ler a imagem escolhida.", erro);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function carregarImagem(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const imagem = new Image();
    imagem.onload = () => resolve(imagem);
    imagem.onerror = () => reject(new ErroDeValidacao("A imagem não pôde ser aberta."));
    imagem.src = url;
  });
}
