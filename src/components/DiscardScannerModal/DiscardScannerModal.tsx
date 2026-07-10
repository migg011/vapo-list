import { useState, useRef, useCallback, useEffect } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { X, Barcode, Package, Loader2, AlertCircle } from "lucide-react";
import type { ParsedItem } from "@/lib/parseSimpleList";
import { resolveEanPipeline } from "@/services/ean/resolveEanPipeline";
import styles from "./DiscardScannerModal.module.css";

interface DiscardScannerModalProps {
  open: boolean;
  onClose: () => void;
  onAddItem: (item: ParsedItem) => Promise<void>;
}

type ScannerState =
  | "init"
  | "scanning"
  | "found"
  | "resolving"
  | "error"
  | "fallback";

const SCANNER_ID = "discard-scanner-host";
const SCAN_CONFIG = {
  fps: 20,
  qrbox: { width: 300, height: 60 },
  formatsToSupport: [Html5QrcodeSupportedFormats.EAN_13],
};

export function DiscardScannerModal({
  open,
  onClose,
  onAddItem,
}: DiscardScannerModalProps) {
  const [state, setState] = useState<ScannerState>("init");
  const [errorMsg, setErrorMsg] = useState("");
  const [scannedEan, setScannedEan] = useState("");
  const [resolvedName, setResolvedName] = useState("");
  const [fallbackName, setFallbackName] = useState("");
  const [isImporting, setIsImporting] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  const stopScanner = useCallback(async () => {
    try {
      if (scannerRef.current) {
        await scannerRef.current.stop();
        scannerRef.current.clear();
        scannerRef.current = null;
      }
    } catch {
      // ignore cleanup errors
    }
  }, []);

  const startScanner = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setErrorMsg("");
    setState("init");
    await stopScanner();

    if (!mountedRef.current) {
      startingRef.current = false;
      return;
    }

    const s = new Html5Qrcode(SCANNER_ID);
    scannerRef.current = s;

    try {
      await s.start(
        { facingMode: "environment" },
        SCAN_CONFIG,
        (decodedText) => {
          if (!mountedRef.current) return;
          const ean = decodedText.replace(/\D/g, '');
          if (ean.length < 8) return;
          setScannedEan(ean);
          setState("found");
          stopScanner();
          resolveProduct(ean);
        },
        () => {},
      );
      if (mountedRef.current) {
        setState("scanning");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("NotAllowedError") || msg.includes("Permission")) {
        setErrorMsg("Permissão de câmera negada. Permita nas configurações do navegador.");
      } else if (msg.includes("NotFoundError")) {
        setErrorMsg("Nenhuma câmera encontrada neste dispositivo.");
      } else if (msg.includes("NotReadableError")) {
        setErrorMsg("Câmera em uso por outro aplicativo.");
      } else {
        setErrorMsg("Não foi possível acessar a câmera.");
      }
      setState("error");
    } finally {
      startingRef.current = false;
    }
  }, [stopScanner]);

  const resolveProduct = useCallback(async (ean: string) => {
    if (!mountedRef.current) return;
    setState("resolving");

    try {
      const result = await resolveEanPipeline(ean);

      if (!mountedRef.current) return;

      if (result.resolved && result.parsedItem) {
        setResolvedName(result.parsedItem.name);
        await onAddItem(result.parsedItem);
        if (mountedRef.current) {
          setState("init");
          setScannedEan("");
          setResolvedName("");
          setTimeout(() => startScanner(), 800);
        }
      } else {
        setState("fallback");
        setFallbackName(result.suggestedName ?? "");
      }
    } catch {
      if (mountedRef.current) {
        setState("fallback");
        setFallbackName("");
      }
    }
  }, [onAddItem, startScanner]);

  const handleFallbackSubmit = useCallback(async () => {
    const name = fallbackName.trim();
    if (!name) return;
    setIsImporting(true);
    try {
      await onAddItem({
        name,
        qty: 1,
        categoryId: "outros",
      });
      if (mountedRef.current) {
        setState("init");
        setScannedEan("");
        setFallbackName("");
        setIsImporting(false);
        setTimeout(() => startScanner(), 800);
      }
    } catch {
      setIsImporting(false);
    }
  }, [fallbackName, onAddItem, startScanner]);

  const handleClose = useCallback(() => {
    stopScanner();
    onClose();
  }, [stopScanner, onClose]);

  useEffect(() => {
    if (open) {
      setState("init");
      setScannedEan("");
      setResolvedName("");
      setFallbackName("");
      setErrorMsg("");
      setTimeout(() => startScanner(), 300);
    } else {
      stopScanner();
    }
    return () => { mountedRef.current = false; };
  }, [open, startScanner, stopScanner]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  if (!open) return null;

  return (
    <div className={styles.overlay} onClick={handleClose}>
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>Bipar Descarte</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={styles.scannerContainer}>
          <div id={SCANNER_ID} className={styles.scannerHost} />

          {state === "scanning" && (
            <div className={styles.guideOverlay}>
              <div className={styles.guideBox}>
                <div className={styles.guideLine} />
                <span className={styles.guideLabel}>Posicione o código de barras aqui</span>
              </div>
            </div>
          )}

          {(state === "init" || state === "resolving") && (
            <div className={styles.stateOverlay}>
              <div className={styles.spinner} />
              <span className={styles.successMsg}>
                {state === "init" ? "Iniciando câmera..." : "Identificando produto..."}
              </span>
            </div>
          )}

          {state === "error" && (
            <div className={styles.stateOverlay}>
              <AlertCircle className="h-8 w-8" style={{ color: 'hsl(0 70% 65%)' }} />
              <span className={styles.errorMsg}>{errorMsg}</span>
            </div>
          )}

          {(state === "found") && (
            <div className={styles.stateOverlay}>
              <Barcode className="h-8 w-8" style={{ color: 'hsl(142 70% 60%)' }} />
              <span className={styles.successMsg}>Código lido: {scannedEan}</span>
            </div>
          )}
        </div>

        {state === "fallback" && (
          <div className={styles.fallbackForm}>
            <label className={styles.fallbackLabel}>
              <Package className="h-4 w-4" style={{ display: 'inline', marginRight: 6 }} />
              Produto não encontrado. Qual é o nome?
            </label>
            <input
              className={styles.fallbackInput}
              type="text"
              value={fallbackName}
              onChange={(e) => setFallbackName(e.target.value)}
              placeholder="Ex: Leite Integral 1L"
              disabled={isImporting}
              autoFocus
            />
            <p className={styles.fallbackHint}>
              Código: {scannedEan} &mdash; O nome será salvo para reconhecimento futuro.
            </p>
          </div>
        )}

        <div className={styles.footer}>
          {state === "error" || state === "init" ? (
            <>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={handleClose}
              >
                Fechar
              </button>
              {state === "error" && (
                <button
                  type="button"
                  className={styles.confirmBtn}
                  onClick={startScanner}
                >
                  Tentar novamente
                </button>
              )}
            </>
          ) : state === "fallback" ? (
            <>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={handleClose}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                disabled={!fallbackName.trim() || isImporting}
                onClick={handleFallbackSubmit}
              >
                {isImporting ? "Adicionando..." : "Adicionar"}
              </button>
            </>
          ) : state === "found" || state === "resolving" ? (
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleClose}
              style={{ width: '100%' }}
            >
              Cancelar
            </button>
          ) : (
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleClose}
              style={{ width: '100%' }}
            >
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}