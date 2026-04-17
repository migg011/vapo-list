import { useEffect } from 'react';
import ShoppingApp from '@/components/ShoppingApp/ShoppingApp';
import '@/styles/global.css';

const Index = () => {
  // Garante que NENHUM service worker antigo persista no preview do Lovable
  // (PWA real só ativa em build de produção via vite-plugin-pwa).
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

  return <ShoppingApp />;
};

export default Index;
