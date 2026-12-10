import { useEffect, useCallback, useState, useRef } from "react";
import { X, Camera, CameraOff, AlertCircle, Flashlight, FlashlightOff, ImagePlus, History, Copy, Trash2, RotateCcw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/componentes/ui/dialog";
import { Button } from "@/componentes/ui/button";
import { useScannerDeNfce, type EstadoDoScanner } from "@/ganchos/ui/useScannerDeNfce";
import { validarQrCodeDaNfce } from "@/servicos/nfce/validarNfce";
import { lerQrDeArquivo } from "@/servicos/nfce/lerQrDeImagem";
import {
  apagarQrDaSala, carregarHistoricoDeQrDaSala, lerHistoricoDeQr, mesclarHistoricoDeQr,
  registrarQrNoHistorico, removerQrDoHistorico,
  type OrigemDoRegistroDeQr, type RegistroDeQr,
} from "@/servicos/nfce/historicoDeQr";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";

interface PropsDoScannerDeNfce {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (data: DadosDaNfce) => void;
  /** Sala para mesclar o histórico sincronizado (Sprint 12); sem ela, só o local. */
  idDaSala?: string | null;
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

export function ScannerDeNfce({
  open,
  onOpenChange,
  onScan,
  idDaSala = null,
}: PropsDoScannerDeNfce) {
  const molduraRef = useRef<HTMLDivElement>(null);
  const { state, videoRef, errorMessage, hasTorch, torchOn, toggleTorch, start, stop } = useScannerDeNfce(molduraRef);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const [manualUrl, setManualUrl] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [erroManual, setErroManual] = useState<string | null>(null);
  const [historico, setHistorico] = useState<RegistroDeQr[]>([]);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [erroGaleria, setErroGaleria] = useState<string | null>(null);
  const [avisoCopiado, setAvisoCopiado] = useState(false);
  const entradaDeArquivoRef = useRef<HTMLInputElement>(null);
  // Origem do próximo despacho manual/galeria/histórico: a câmera despacha
  // pelo hook, as outras vias marcam a origem aqui antes de despachar.
  const origemDoDespachoRef = useRef<OrigemDoRegistroDeQr>("camera");

  const despacharLeitura = useCallback((dados: DadosDaNfce, origem: OrigemDoRegistroDeQr) => {
    origemDoDespachoRef.current = origem;
    window.dispatchEvent(new CustomEvent<DadosDaNfce>("nfce-scanned", { detail: dados }));
  }, []);

  useEffect(() => {
    if (open) {
      setHistorico(lerHistoricoDeQr());
      if (idDaSala) {
        // Mescla o espelho da sala com o local: a leitura mais recente de
        // cada chave vence. Falha aqui só degrada — o histórico local segue.
        void carregarHistoricoDeQrDaSala(idDaSala)
          .then((remoto) => setHistorico((atual) => mesclarHistoricoDeQr(atual, remoto)))
          .catch((erro: unknown) => {
            registrarDegradacao({
              modulo: "ScannerDeNfce",
              mensagem: "Não foi possível carregar o histórico de QRs da sala; o local continua valendo.",
              causa: erro,
              chave: "carregar-qr-da-sala",
            });
          });
      }
      start();
    } else {
      // O erro de digitação não sobrevive ao fechamento: na reabertura a
      // mensagem antiga não faz mais sentido.
      setErroManual(null);
      setErroGaleria(null);
      setAvisoCopiado(false);
      stop();
    }
  }, [open, idDaSala, start, stop]);

  useEffect(() => {
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent<DadosDaNfce>;
      registrarQrNoHistorico(customEvent.detail, origemDoDespachoRef.current);
      origemDoDespachoRef.current = "camera";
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
    const urlDigitada = manualUrl.trim();
    if (!urlDigitada) return;

    // O caminho manual passa pela MESMA validação do QR Code: despachar
    // accessKey vazio furava o registro de duplicata e deixava texto
    // arbitrário chegar à API como URL.
    const validacao = validarQrCodeDaNfce(urlDigitada);
    if (!validacao.valid) {
      setErroManual(validacao.error);
      return;
    }
    setErroManual(null);
    despacharLeitura(validacao.data, "manual");
  }, [manualUrl, despacharLeitura]);

  const handleGaleria = useCallback(async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setErroGaleria(null);
    try {
      const conteudo = await lerQrDeArquivo(arquivo);
      const validacao = validarQrCodeDaNfce(conteudo);
      if (!validacao.valid) {
        setErroGaleria(validacao.error);
        return;
      }
      despacharLeitura(validacao.data, "galeria");
    } catch (erro) {
      registrarDegradacao({
        modulo: "ScannerDeNfce",
        mensagem: "Falha ao ler o QR Code da imagem escolhida.",
        causa: erro,
        chave: "ler-qr-da-galeria",
      });
      setErroGaleria(erro instanceof Error ? erro.message : "Não foi possível ler esta imagem.");
    }
  }, [despacharLeitura]);

  const handleCopiarChave = useCallback(async (accessKey: string) => {
    try {
      await navigator.clipboard.writeText(accessKey);
      setAvisoCopiado(true);
    } catch (erro) {
      registrarDegradacao({
        modulo: "ScannerDeNfce",
        mensagem: "Não foi possível copiar a chave da nota.",
        causa: erro,
        chave: "copiar-chave-nfce",
      });
    }
  }, []);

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
                <div ref={molduraRef} className="w-56 h-56 border-2 border-white/60 rounded-lg shadow-lg" />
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
            <p role="status" className="text-xs text-muted-foreground text-center">
              {errorMessage ?? "Posicione o QR Code dentro da moldura"}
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
              <>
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
                {erroManual && (
                  <p className="mt-2 text-xs text-red-400 text-center">{erroManual}</p>
                )}
              </>
            )}

            <div className="mt-2 flex gap-2">
              <Button
                variant="outline"
                className="flex-1 text-sm"
                onClick={() => entradaDeArquivoRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4 mr-2" />
                Ler QR da galeria
              </Button>
              <input
                ref={entradaDeArquivoRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Escolher imagem com o QR Code da nota fiscal"
                onChange={(e) => {
                  void handleGaleria(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Button
                variant="outline"
                className="flex-1 text-sm"
                onClick={() => {
                  setHistorico(lerHistoricoDeQr());
                  setMostrarHistorico((atual) => !atual);
                }}
              >
                <History className="h-4 w-4 mr-2" />
                {mostrarHistorico ? "Ocultar histórico" : `Histórico de QRs${historico.length ? ` (${historico.length})` : ""}`}
              </Button>
            </div>
            {erroGaleria && (
              <p className="mt-2 text-xs text-red-400 text-center">{erroGaleria}</p>
            )}

            {mostrarHistorico && (
              <div className="mt-2 space-y-1.5">
                {historico.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-2">
                    Nenhum QR lido neste aparelho ainda.
                  </p>
                ) : historico.map((registro) => (
                  <div
                    key={registro.dados.accessKey}
                    className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">
                        Nota final {registro.dados.accessKey.slice(-6)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {new Date(registro.lidoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                        {" · "}
                        {registro.origem === "camera" ? "câmera" : registro.origem === "galeria" ? "galeria" : registro.origem === "manual" ? "manual" : "histórico"}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="p-1.5 rounded hover:bg-muted"
                      aria-label={`Copiar a chave da nota final ${registro.dados.accessKey.slice(-6)}`}
                      title="Copiar chave"
                      onClick={() => void handleCopiarChave(registro.dados.accessKey)}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded hover:bg-muted"
                      aria-label={`Remover a nota final ${registro.dados.accessKey.slice(-6)} do histórico`}
                      title="Remover do histórico"
                      onClick={() => {
                        setHistorico(removerQrDoHistorico(registro.dados.accessKey));
                        if (idDaSala) {
                          void apagarQrDaSala({ idDaSala, accessKey: registro.dados.accessKey });
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => despacharLeitura(registro.dados, "historico")}
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1" />
                      Usar
                    </Button>
                  </div>
                ))}
                {avisoCopiado && (
                  <p role="status" className="text-xs text-muted-foreground text-center">Chave copiada.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
