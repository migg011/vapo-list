//FRONTEND

import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/authProvider";
import { useVersionCheck } from "@/hooks/firebase/useVersionCheck";
import { UpdateBanner } from "@/components/UpdateBanner";
import { TopToastProvider } from "@/contexts/TopToastContext";
import { SessionIntegrityProvider } from "@/contexts/SessionIntegrityContext";
import { UpdateManager } from "@/components/UpdateManager";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import Index from "./pages/Index";
import JoinRoomPage from "./pages/JoinRoomPage";
import FinalizePage from "./pages/FinalizePage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, gcTime: 1000 * 60 * 10 },
  },
});

function VersionCheckProvider({ children }: { children: React.ReactNode }) {
  const { newVersion } = useVersionCheck();
  const [dismissed, setDismissed] = useState(false);

  return (
    <>
      {children}
      {newVersion && !dismissed && (
        <UpdateBanner
          onUpdate={() => window.location.reload()}
          onDismiss={() => setDismissed(true)}
        />
      )}
    </>
  );
}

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
      <AuthProvider>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TooltipProvider>
            <TopToastProvider>
              <SessionIntegrityProvider>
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
                      <VersionCheckProvider>
                        <Routes>
                          <Route path="/" element={<Index />} />
                          <Route path="/join/:id" element={<JoinRoomPage />} />
                          <Route
                            path="/room/:roomId/finalize"
                            element={<FinalizePage />}
                          />
                          <Route path="*" element={<NotFound />} />
                        </Routes>
                      </VersionCheckProvider>
                    </ErrorBoundary>
                  </HydrationSafe>
                </BrowserRouter>
              </SessionIntegrityProvider>
            </TopToastProvider>
          </TooltipProvider>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;
