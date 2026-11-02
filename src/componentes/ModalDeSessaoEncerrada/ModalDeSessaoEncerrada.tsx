import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowLeft, LifeBuoy } from "lucide-react";
import { useIntegridadeDeSessao } from "@/contextos/ContextoDeIntegridadeDeSessao";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";
import styles from "@/componentes/ModalDeSessaoEncerrada/ModalDeSessaoEncerrada.module.css";

const MESSAGES: Record<string, { title: string; body: string }> = {
  owner_deleted: {
    title: "Lista encerrada",
    body: "O proprietário desta lista a removeu permanentemente. Todos os dados foram apagados.",
  },
  not_found: {
    title: "Lista indisponível",
    body: "Esta sala não foi encontrada ou não está mais disponível. Ela pode ter sido removida ou o código pode estar inválido.",
  },
};

interface PropsDoModalDeSessaoEncerrada {
  /**
   * Sala que assume a sessão depois do encerramento. Ausente = tela de
   * início. A sala encerrada já saiu do índice antes de o modal aparecer.
   */
  proximaSala?: SalaDoIndice | null;
}

export function ModalDeSessaoEncerrada({
  proximaSala,
}: PropsDoModalDeSessaoEncerrada) {
  const { session, resetSession } = useIntegridadeDeSessao();
  const { showToast } = useAvisoSuperior();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (session.status === "ending" || session.status === "ended") {
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
    }
  }, [session.status]);

  const handleGoHome = useCallback(() => {
    resetSession(proximaSala?.idDaSala);
  }, [resetSession, proximaSala]);

  const handleSupport = useCallback(() => {
    showToast("Suporte em desenvolvimento — estará disponível em breve 👷", "informacao");
  }, [showToast]);

  if (session.status !== "ending" && session.status !== "ended") return null;

  const msg = MESSAGES[session.reason ?? "not_found"];

  return createPortal(
    <div className={`${styles.overlay}${visible ? ` ${styles.visible}` : ""}`}>
      <div className={styles.card}>
        <div className={styles.iconWrap}>
          <AlertTriangle className={styles.icon} />
        </div>
        <h2 className={styles.title}>{msg.title}</h2>
        <p className={styles.body}>{msg.body}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.btnSecondary} onClick={handleSupport}>
            <LifeBuoy className={styles.btnIcon} />
            Contatar suporte
          </button>
          <button type="button" className={styles.btnPrimary} onClick={handleGoHome}>
            <ArrowLeft className={styles.btnIcon} />
            {proximaSala ? `Ir para ${proximaSala.rotulo}` : "Ir para início"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
