export interface ProcessedImage {
  dataUrl: string;
  strategy: string;
}

function imageDataToCanvas(
  imageData: ImageData,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL("image/png");
}

function loadImageToCanvas(source: string | HTMLVideoElement): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;

    if (source instanceof HTMLVideoElement) {
      canvas.width = source.videoWidth;
      canvas.height = source.videoHeight;
      ctx.drawImage(source, 0, 0);
      resolve(canvas);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = source;
  });
}

export async function captureVideoFrame(
  video: HTMLVideoElement
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(video, 0, 0);
  return canvas;
}

function applyGrayscale(imageData: ImageData): ImageData {
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const avg = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    data[i] = avg;
    data[i + 1] = avg;
    data[i + 2] = avg;
  }
  return imageData;
}

function applyContrast(imageData: ImageData, factor: number): ImageData {
  const data = imageData.data;
  const intercept = 128 * (1 - factor);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, Math.max(0, data[i] * factor + intercept));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] * factor + intercept));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] * factor + intercept));
  }
  return imageData;
}

function applyThreshold(imageData: ImageData, threshold: number): ImageData {
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    const val = gray > threshold ? 255 : 0;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
  }
  return imageData;
}

function applySharpen(imageData: ImageData, width: number, height: number): ImageData {
  const src = new Uint8ClampedArray(imageData.data);
  const dst = imageData.data;
  const kernel = [0, -1, 0, -1, 5, -1, 0, -1, 0];

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      for (let c = 0; c < 3; c++) {
        let val = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const idx = ((y + ky) * width + (x + kx)) * 4 + c;
            val += src[idx] * kernel[(ky + 1) * 3 + (kx + 1)];
          }
        }
        dst[(y * width + x) * 4 + c] = Math.min(255, Math.max(0, val));
      }
    }
  }
  return imageData;
}

function applyUpscale(
  canvas: HTMLCanvasElement,
  scale: number
): HTMLCanvasElement {
  const newW = Math.round(canvas.width * scale);
  const newH = Math.round(canvas.height * scale);
  const upscaled = document.createElement("canvas");
  upscaled.width = newW;
  upscaled.height = newH;
  const ctx = upscaled.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, newW, newH);
  return upscaled;
}

function applyBrightness(imageData: ImageData, amount: number): ImageData {
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, Math.max(0, data[i] + amount));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + amount));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + amount));
  }
  return imageData;
}

function getStrategyLabel(strategyIndex: number): string {
  const labels = [
    "original",
    "grayscale",
    "high-contrast",
    "threshold-128",
    "threshold-160",
    "sharpen",
    "upscale-1.5x",
    "grayscale+contrast",
    "grayscale+threshold",
    "brightness-up",
    "sharpen+contrast",
    "upscale-2x",
  ];
  return labels[strategyIndex] ?? `strategy-${strategyIndex}`;
}

export async function preprocessAndTryAll(
  source: string | HTMLVideoElement,
  decodeFn: (dataUrl: string) => Promise<string | null>
): Promise<{ dataUrl: string; strategy: string; result: string } | null> {
  const originalCanvas = await loadImageToCanvas(source);
  const originalDataUrl = canvasToDataUrl(originalCanvas);

  const originalResult = await decodeFn(originalDataUrl);
  if (originalResult) {
    return { dataUrl: originalDataUrl, strategy: "original", result: originalResult };
  }

  const strategies: Array<(canvas: HTMLCanvasElement) => HTMLCanvasElement> = [
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyGrayscale(imgData);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyGrayscale(imgData);
      applyContrast(imgData, 1.8);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyGrayscale(imgData);
      applyThreshold(imgData, 128);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyGrayscale(imgData);
      applyThreshold(imgData, 160);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applySharpen(imgData, c.width, c.height);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => applyUpscale(c, 1.5),
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyGrayscale(imgData);
      applyContrast(imgData, 1.5);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyGrayscale(imgData);
      applyThreshold(imgData, 140);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applyBrightness(imgData, 30);
      applyContrast(imgData, 1.3);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => {
      const ctx = c.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      applySharpen(imgData, c.width, c.height);
      applyContrast(imgData, 1.4);
      ctx.putImageData(imgData, 0, 0);
      return c;
    },
    (c) => applyUpscale(c, 2),
  ];

  for (let i = 0; i < strategies.length; i++) {
    const processed = strategies[i](document.createElement("canvas"));
    const origCtx = originalCanvas.getContext("2d")!;
    processed.width = originalCanvas.width;
    processed.height = originalCanvas.height;
    const processedCtx = processed.getContext("2d")!;
    origCtx.drawImage(originalCanvas, 0, 0);
    strategies[i](processed);

    const dataUrl = canvasToDataUrl(processed);
    const result = await decodeFn(dataUrl);
    if (result) {
      return { dataUrl, strategy: getStrategyLabel(i + 1), result };
    }
  }

  return null;
}

export function extractQRCandidateRegions(
  source: string | HTMLVideoElement
): Promise<Array<{ canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number }>> {
  return new Promise(async (resolve) => {
    const canvas = await loadImageToCanvas(source);
    const { width, height } = canvas;
    const regionSize = Math.min(width, height) * 0.4;
    const regions: Array<{ canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number }> = [];

    const gridCols = 3;
    const gridRows = 3;
    const stepX = Math.floor((width - regionSize) / (gridCols - 1 || 1));
    const stepY = Math.floor((height - regionSize) / (gridRows - 1 || 1));

    for (let gy = 0; gy < gridRows; gy++) {
      for (let gx = 0; gx < gridCols; gx++) {
        const x = Math.min(gx * stepX, width - regionSize);
        const y = Math.min(gy * stepY, height - regionSize);
        const regionCanvas = document.createElement("canvas");
        regionCanvas.width = regionSize;
        regionCanvas.height = regionSize;
        const ctx = regionCanvas.getContext("2d")!;
        ctx.drawImage(canvas, x, y, regionSize, regionSize, 0, 0, regionSize, regionSize);
        regions.push({ canvas: regionCanvas, x, y, w: regionSize, h: regionSize });
      }
    }

    const centerSize = Math.min(width, height) * 0.6;
    const centerX = (width - centerSize) / 2;
    const centerY = (height - centerSize) / 2;
    const centerCanvas = document.createElement("canvas");
    centerCanvas.width = centerSize;
    centerCanvas.height = centerSize;
    const ctx = centerCanvas.getContext("2d")!;
    ctx.drawImage(canvas, centerX, centerY, centerSize, centerSize, 0, 0, centerSize, centerSize);
    regions.push({ canvas: centerCanvas, x: centerX, y: centerY, w: centerSize, h: centerSize });

    resolve(regions.slice(0, 12));
  });
}

export {
  loadImageToCanvas,
  applyGrayscale,
  applyContrast,
  applyThreshold,
  applySharpen,
  applyUpscale,
  applyBrightness,
};
