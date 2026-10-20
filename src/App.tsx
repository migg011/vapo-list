import { Suspense, lazy, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/componentes/ui/tooltip";
import { ProvedorDeAutenticacao } from "@/biblioteca/provedorDeAutenticacao";
import { ProvedorDeAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { ProvedorDeIntegridadeDeSessao } from "@/contextos/ContextoDeIntegridadeDeSessao";
import { GerenciadorDeAtualizacao } from "@/componentes/GerenciadorDeAtualizacao/GerenciadorDeAtualizacao";
import { LimiteDeErro } from "@/componentes/LimiteDeErro/LimiteDeErro";


const PaginaDeEntrada = lazy(() => import("./paginas/PaginaDeEntrada"));
const PaginaDeEntradaNaSala = lazy(() => import("./paginas/PaginaDeEntradaNaSala"));
const PaginaDeFinalizarMes = lazy(() => import("./paginas/PaginaDeFinalizarMes"));
const PaginaNaoEncontrada = lazy(() => import("./paginas/PaginaNaoEncontrada"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, gcTime: 1000 * 60 * 10 },
  },
});

function HidratacaoSegura({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) return <div className="min-h-screen bg-background" />;
  return <>{children}</>;
}

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ProvedorDeAutenticacao>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TooltipProvider>
            <ProvedorDeAvisoSuperior>
              <ProvedorDeIntegridadeDeSessao>
                <GerenciadorDeAtualizacao />                <BrowserRouter
                  future={{
                    v7_startTransition: true,
                    v7_relativeSplatPath: true,
                  }}
                >
                  <HidratacaoSegura>
                    <LimiteDeErro>
                      <Suspense fallback={<div className="min-h-screen bg-background" />}>
                        <Routes>
                          <Route path="/" element={<PaginaDeEntrada />} />
                          <Route path="/join/:id" element={<PaginaDeEntradaNaSala />} />
                          <Route
                            path="/room/:roomId/finalize"
                            element={<PaginaDeFinalizarMes />}
                          />
                          <Route path="*" element={<PaginaNaoEncontrada />} />
                        </Routes>
                      </Suspense>
                    </LimiteDeErro>
                  </HidratacaoSegura>
                </BrowserRouter>
              </ProvedorDeIntegridadeDeSessao>
            </ProvedorDeAvisoSuperior>
          </TooltipProvider>
        </ThemeProvider>
      </ProvedorDeAutenticacao>
    </QueryClientProvider>
  );
};

export default App;
