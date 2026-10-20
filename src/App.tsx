import { Suspense, lazy, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProvedorDeAutenticacao } from "@/biblioteca/provedorDeAutenticacao";
import { ProvedorDeAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { ProvedorDeIntegridadeDeSessao } from "@/contextos/ContextoDeIntegridadeDeSessao";
import { UpdateManager } from "@/components/UpdateManager";
import { ErrorBoundary } from "@/components/ErrorBoundary";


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
                <UpdateManager />
                <Toaster />
                <Sonner />
                <BrowserRouter
                  future={{
                    v7_startTransition: true,
                    v7_relativeSplatPath: true,
                  }}
                >
                  <HydrationSafe>
                    <ErrorBoundary>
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
                    </ErrorBoundary>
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
