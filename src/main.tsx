import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./estilos/tema.css";
import { shouldReloadAfterModuleFailure } from './utilitarios/carregarPreguizosamente';

window.addEventListener('unhandledrejection', (event) => {
  if (shouldReloadAfterModuleFailure(event.reason)) {
    event.preventDefault();
    if (!sessionStorage.getItem('pwa_retry_global')) {
      sessionStorage.setItem('pwa_retry_global', '1');
      window.location.reload();
    }
  }
});

createRoot(document.getElementById("root")!).render(<App />);
