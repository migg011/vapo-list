import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./estilos/tema.css";

window.addEventListener('unhandledrejection', (event) => {
  const msg = event.reason?.message ?? String(event.reason);
  if (
    msg.includes('Loading chunk') ||
    msg.includes('dynamically imported module') ||
    msg.includes('Failed to fetch') ||
    msg.includes('ChunkLoadError')
  ) {
    event.preventDefault();
    if (!sessionStorage.getItem('pwa_retry_global')) {
      sessionStorage.setItem('pwa_retry_global', '1');
      window.location.reload();
    }
  }
});

createRoot(document.getElementById("root")!).render(<App />);
