import { useRef, useEffect } from "react";
import { Loader2, Download } from "lucide-react";

interface PropsDaSobreposicaoDeAtualizacao {
  onConfirm: () => void;
  onDismiss: () => void;
  updating: boolean;
}

export function SobreposicaoDeAtualizacao({ onConfirm, onDismiss, updating }: PropsDaSobreposicaoDeAtualizacao) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (cardRef.current) {
      cardRef.current.focus({ preventScroll: true });
    }
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.6)",
        backdropFilter: "blur(4px)",
      }}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        style={{
          background: "hsl(var(--card))",
          color: "hsl(var(--card-foreground))",
          borderRadius: "12px",
          padding: "2rem",
          maxWidth: "24rem",
          width: "90%",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
          outline: "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1rem" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              background: "hsl(142 76% 36% / 0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Download style={{ width: "20px", height: "20px", color: "hsl(142 76% 36%)" }} />
          </div>
          <div>
            <h2 style={{ fontSize: "1rem", fontWeight: 600, margin: 0 }}>
              Nova versão disponível
            </h2>
            <span
              style={{
                fontSize: "0.7rem",
                fontWeight: 500,
                color: "hsl(142 76% 36%)",
                background: "hsl(142 76% 36% / 0.1)",
                padding: "0.1rem 0.5rem",
                borderRadius: "9999px",
              }}
            >
             Atualização
            </span>
          </div>
        </div>

        <p
          style={{
            fontSize: "0.875rem",
            color: "hsl(var(--muted-foreground))",
            margin: "0 0 1.5rem 0",
            lineHeight: 1.5,
          }}
        >
          Uma nova versão do VapoList está disponível. Atualize para obter as
          últimas correções e melhorias.
        </p>

        <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onDismiss}
            disabled={updating}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: "8px",
              border: "1px solid hsl(var(--border))",
              background: "transparent",
              color: "hsl(var(--foreground))",
              fontSize: "0.875rem",
              fontWeight: 500,
              cursor: updating ? "not-allowed" : "pointer",
              opacity: updating ? 0.5 : 1,
            }}
          >
            Dispensar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={updating}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: "8px",
              border: "none",
              background: "hsl(142 76% 36%)",
              color: "#fff",
              fontSize: "0.875rem",
              fontWeight: 500,
              cursor: updating ? "not-allowed" : "pointer",
              opacity: updating ? 0.8 : 1,
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            {updating && <Loader2 style={{ width: "16px", height: "16px", animation: "spin 1s linear infinite" }} />}
            {updating ? "Atualizando..." : "Atualizar agora"}
          </button>
        </div>
      </div>
    </div>
  );
}
