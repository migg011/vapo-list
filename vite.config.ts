import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode, command }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    {
      name: 'politica-de-conexao-do-firebase',
      configResolved(configuracao) {
        if (command === "build" && mode === "production" &&
            !/^AIza[\w-]{35}$/.test(configuracao.env.VITE_FIREBASE_API_KEY ?? "")) {
          throw new Error("A chave pública do Firebase está ausente ou inválida. Execute o build de produção no ambiente da Vercel.");
        }
      },
      configureServer(servidor) {
        if (process.env.VITE_USAR_EMULADORES !== "true" || process.env.GCLOUD_PROJECT !== "demo-vapolist") return;
        servidor.middlewares.use("/api/transferir-perfil", (requisicao, resposta, continuar) => {
          void servidor.ssrLoadModule("/api/transferir-perfil.ts")
            .then((modulo: typeof import("./api/transferir-perfil")) => modulo.default(requisicao, resposta))
            .catch(continuar);
        });
      },
      transformIndexHtml(html: string): string {
        if (command === "serve" && process.env.VITE_USAR_EMULADORES === "true") {
          return html
            .replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:8080 http://127.0.0.1:9099")
            .replace("frame-src ", "frame-src http://127.0.0.1:9099/emulator/auth/iframe ");
        }
        const dominio = loadEnv(mode, process.cwd(), "VITE_FIREBASE_AUTH_DOMAIN").VITE_FIREBASE_AUTH_DOMAIN?.trim();
        if (!dominio || !/^[a-z0-9.-]+\.[a-z0-9-]+$/i.test(dominio)) return html;
        return html.replace("frame-src ", `frame-src https://${dominio}/__/auth/iframe `);
      },
    },
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "favicon.ico"],
      workbox: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        skipWaiting: true,
        clientsClaim: true,
        // O PDF (jspdf + html2canvas + dompurify, ~655 kB) só é usado quando
        // o usuário exporta um mês: sai do precache de instalação e passa a
        // ser baixado sob demanda. Trade-off aceito: exportar PDF offline
        // exige um uso online antes (o resto do app segue offline-first).
        globIgnores: [
          "**/exportacao-*.js",
          "**/html2canvas*.js",
          "**/purify*.js",
        ],
      },
      cleanupOutdatedCaches: true,
      manifest: {
        name: "VapoList",
        short_name: "Vapo",
        description:
          "Organize suas compras com velocidade, praticidade e funcionamento offline.",
        background_color: "#0a0a0a",
        theme_color: "#0a0a0a",
        display: "standalone",
        start_url: "/",
        // Ícones voltam quando os PNGs (192/512) forem gerados de verdade:
        // sem assets, o prompt de instalação não constrói ícone nenhum.
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Só entries VIVAS (toast/dropdown-menu morreram com o shadcn da
        // fase 10 — referências mortas no mapa só confundem o Rollup) e
        // só os fluxos estáveis entre releases, para preservar o cache
        // dos chunks: firebase separado do vendedor, UI radix juntas.
        // O SDK do Firebase sai em três chunks porque cada pacote muda em
        // cadência própria (auth quase nunca; firestore a cada upgrade):
        // assim um release novo invalida só o pedaço que mudou, e os três
        // baixam em paralelo.
        manualChunks: {
          "firebase-app": ["firebase/app"],
          "firebase-auth": ["firebase/auth"],
          "firebase-firestore": ["firebase/firestore"],
          vendor: ["react", "react-dom", "react-router-dom"],
          ui: ["@radix-ui/react-dialog", "@radix-ui/react-popover", "@radix-ui/react-select", "@radix-ui/react-slot", "@radix-ui/react-tooltip", "@radix-ui/react-alert-dialog"],
        },
      },
    },
  },
}));
