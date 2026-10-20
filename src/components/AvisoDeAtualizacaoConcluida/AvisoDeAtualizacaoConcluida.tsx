import { useState, useEffect } from "react";
import { CheckCircle2 } from "lucide-react";

interface PropsDoAvisoDeAtualizacaoConcluida {
  show: boolean;
  onDone: () => void;
}

export function AvisoDeAtualizacaoConcluida({ show, onDone }: PropsDoAvisoDeAtualizacaoConcluida) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (show) {
      setVisible(true);
      const timer = setTimeout(() => {
        setVisible(false);
        setTimeout(onDone, 400);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [show, onDone]);

  if (!show) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: "1.5rem",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 9999,
        opacity: visible ? 1 : 0,
        transition: "opacity 0.4s ease",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          padding: "0.75rem 1.25rem",
          borderRadius: "10px",
          background: "hsl(142 76% 36%)",
          color: "#fff",
          fontSize: "0.875rem",
          fontWeight: 500,
          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.3)",
          whiteSpace: "nowrap",
        }}
      >
        <CheckCircle2 style={{ width: "18px", height: "18px", flexShrink: 0 }} />
        Sistema atualizado com sucesso
      </div>
    </div>
  );
}
