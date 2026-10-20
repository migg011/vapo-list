import { useEffect, useCallback, useState, useRef } from "react";
import { X, Camera, CameraOff, AlertCircle, Flashlight, FlashlightOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useScannerDeNfce, type EstadoDoScanner } from "@/ganchos/ui/useScannerDeNfce";
import type { DadosDaNfce } from "@/services/nfce/tipos";

interface NFCeScannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (data: DadosDaNfce) => void;
}

function StatusIndicator({ state }: { state: EstadoDoScanner }) {
  const config: Record<EstadoDoScanner, { label: string; color: string }> = {
    idle: { label: "Pronto", color: "bg-gray-400" },
    requesting: { label: "Solicitando câmera...", color: "bg-yellow-400 animate-pulse" },
    scanning: { label: "Escaneando...", color: "bg-green-400 animate-pulse" },
    decoding: { label: "Código detectado!", color: "bg-green-500" },
    denied: { label: "Câmera negada", color: "bg-red-400" },
    error: { label: "Erro", color: "bg-red-400" },
  };
  const { label, color } = config[state];

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
    </div>
  );
}

export function NFCeScannerModal({
  open,
  onOpenChange,
  onScan,
}: NFCeScannerModalProps) {
  const { state, videoRef, errorMessage, hasTorch, torchOn, toggleTorch, start, stop } = useScannerDeNfce();
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const [manualUrl, setManualUrl] = useState("");
  const [showManual, setShowManual] = useState(false);

  useEffect(() => {
    if (open) {
      start();
    } else {
      stop();
    }
  }, [open, start, stop]);

  useEffect(() => {
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent<DadosDaNfce>;
      onScan(customEvent.detail);
      onOpenChange(false);
    };
    window.addEventListener("nfce-scanned", handler);
    return () => window.removeEventListener("nfce-scanned", handler);
  }, [onScan, onOpenChange]);

  const attachVideo = useCallback(() => {
    if (videoRef.current && videoContainerRef.current) {
      const container = videoContainerRef.current;
      if (!container.contains(videoRef.current)) {
        container.appendChild(videoRef.current);
        videoRef.current.style.width = "100%";
        videoRef.current.style.height = "100%";
        videoRef.current.style.objectFit = "cover";
        videoRef.current.style.borderRadius = "0.5rem";
      }
    }
  }, [videoRef]);

  useEffect(() => {
    if (state === "scanning") {
      attachVideo();
    }
  }, [state, attachVideo]);

  const handleManualSubmit = useCallback(() => {
    if (!manualUrl.trim()) return;
    const event = new CustomEvent<DadosDaNfce>("nfce-scanned", {
      detail: {
        accessKey: "",
        state: "",
        stateName: "",
        url: manualUrl.trim(),
        raw: manualUrl.trim(),
      },
    });
    window.dispatchEvent(event);
  }, [manualUrl]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-4 pt-4 pb-2">
          <DialogTitle className="flex items-center justify-between">
            Escanear NFC-e
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </DialogTitle>
          <DialogDescription>
            Aponte a câmera para o QR Code da nota fiscal
          </DialogDescription>
        </DialogHeader>

        <div className="relative aspect-[4/3] bg-black mx-4 rounded-lg overflow-hidden">
          {state === "scanning" || state === "decoding" ? (
            <div ref={videoContainerRef} className="absolute inset-0" />
          ) : state === "denied" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
              <CameraOff className="h-12 w-12 text-red-400" />
              <p className="text-sm text-center px-4">{errorMessage}</p>
            </div>
          ) : state === "error" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
              <AlertCircle className="h-12 w-12 text-red-400" />
              <p className="text-sm text-center px-4">{errorMessage}</p>
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
              <Camera className="h-12 w-12 text-gray-400" />
              <p className="text-sm text-gray-400">
                {state === "requesting" ? "Solicitando acesso à câmera..." : "Inicializando..."}
              </p>
            </div>
          )}

          {(state === "scanning" || state === "decoding") && (
            <>
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-56 h-56 border-2 border-white/60 rounded-lg shadow-lg" />
              </div>
              {hasTorch && (
                <button
                  type="button"
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                  onClick={toggleTorch}
                >
                  {torchOn ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}
                </button>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-3 space-y-3">
          <StatusIndicator state={state} />

          {state === "scanning" && (
            <p className="text-xs text-muted-foreground text-center">
              Posicione o QR Code dentro da moldura
            </p>
          )}

          {state === "denied" || state === "error" ? (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => start()}
            >
              <Camera className="h-4 w-4 mr-2" />
              Tentar novamente
            </Button>
          ) : null}

          <div className="border-t pt-3">
            <Button
              variant="ghost"
              className="w-full text-sm"
              onClick={() => setShowManual(!showManual)}
            >
              {showManual ? "Ocultar entrada manual" : "Digitar URL manualmente"}
            </Button>

            {showManual && (
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  placeholder="Cole a URL da NFC-e aqui"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border rounded-md bg-background"
                  onKeyDown={(e) => e.key === "Enter" && handleManualSubmit()}
                />
                <Button
                  size="sm"
                  onClick={handleManualSubmit}
                  disabled={!manualUrl.trim()}
                >
                  OK
                </Button>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
