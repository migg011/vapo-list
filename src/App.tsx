import { Suspense, lazy, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProvedorDeAutenticacao } from "@/biblioteca/provedorDeAutenticacao";
import { ProvedorDeAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { ProvedorDeIntegridadeDeSessao } from "@/contextos/ContextoDeIntegridadeDeSessao";
import { GerenciadorDeAtualizacao } from "@/components/GerenciadorDeAtualizacao/GerenciadorDeAtualizacao";
import { LimiteDeErro } from "@/components/LimiteDeErro/LimiteDeErro";


const Index = lazy(() => import("./pages/Index"));
const JoinRoomPage = lazy(() => import("./pages/JoinRoomPage"));
const FinalizePage = lazy(() => import("./pages/FinalizePage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, gcTime: 1000 * 60 * 10 },
  },
});

function HydrationSafe({ children }: { children: React.ReactNode }) {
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
                  <HydrationSafe>
                    <LimiteDeErro>
                      <Suspense fallback={<div className="min-h-screen bg-background" />}>
                        <Routes>
                          <Route path="/" element={<Index />} />
                          <Route path="/join/:id" element={<JoinRoomPage />} />
                          <Route
                            path="/room/:roomId/finalize"
                            element={<FinalizePage />}
                          />
                          <Route path="*" element={<NotFound />} />
                        </Routes>
                      </Suspense>
                    </LimiteDeErro>
                  </HydrationSafe>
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
