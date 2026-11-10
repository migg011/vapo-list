function encontrarLimite(histograma: Uint32Array, descarte: number, passo: 1 | -1): number {
  let limite = passo === 1 ? 0 : 255;
  while (histograma[limite] <= descarte) {
    descarte -= histograma[limite];
    limite += passo;
  }
  return limite;
}

export function realcarContrasteDoQr(pixels: Uint8ClampedArray): void {
  if (pixels.length === 0) return;

  const histograma = new Uint32Array(256);
  for (let indice = 0; indice < pixels.length; indice += 4) {
    const luminancia = Math.round(
      0.299 * pixels[indice] + 0.587 * pixels[indice + 1] + 0.114 * pixels[indice + 2],
    );
    pixels[indice] = luminancia;
    histograma[luminancia]++;
  }

  // Reflexos e sombras isoladas não devem determinar o contraste do papel.
  const descarte = Math.floor(pixels.length / 400);
  const minimo = encontrarLimite(histograma, descarte, 1);
  const maximo = encontrarLimite(histograma, descarte, -1);
  const escala = maximo > minimo ? 255 / (maximo - minimo) : 0;

  for (let indice = 0; indice < pixels.length; indice += 4) {
    const luminancia = escala ? (pixels[indice] - minimo) * escala : pixels[indice];
    pixels[indice] = luminancia;
    pixels[indice + 1] = luminancia;
    pixels[indice + 2] = luminancia;
  }
}
