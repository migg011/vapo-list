import { useEffect } from 'react';
import AplicacaoDeCompras from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras';
import { useIntegridadeDeSessao } from '@/contextos/ContextoDeIntegridadeDeSessao';
import '@/estilos/reposicao.css';

const PaginaDeEntrada = () => {
  const { sessionKey } = useIntegridadeDeSessao();

  useEffect(() => {
    const isInIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
    const isPreviewHost =
      window.location.hostname.includes('id-preview--') ||
      window.location.hostname.includes('lovableproject.com') ||
      window.location.hostname.includes('lovable.app');

    if ((isPreviewHost || isInIframe) && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister());
      });
    }
  }, []);

  return <AplicacaoDeCompras key={sessionKey} />;
};

export default PaginaDeEntrada;
