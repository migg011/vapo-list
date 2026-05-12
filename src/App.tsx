import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { initializeFirebaseApp } from "@/lib/firebase";
import { AuthProvider, useAuth } from "@/lib/authProvider";
import Index from "./pages/Index";
import JoinRoomPage from "./pages/JoinRoomPage";
import FinalizePage from "./pages/FinalizePage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 10,
    },
  },
});

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
        <p className="text-muted-foreground">Inicializando...</p>
      </div>
    </div>
  );
}

function AuthLoader({ children }: { children: React.ReactNode }) {
  const { loading } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || loading) {
    return <LoadingScreen />;
  }

  return <>{children}</>;
}

const App = () => {
  useEffect(() => {
    initializeFirebaseApp().catch((err) => {
      console.error("Failed to initialize Firebase:", err);
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter
              future={{
                v7_startTransition: true,
                v7_relativeSplatPath: true,
              }}
            >
              <AuthLoader>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/join/:id" element={<JoinRoomPage />} />
                  <Route path="/room/:roomId/finalize" element={<FinalizePage />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </AuthLoader>
            </BrowserRouter>
          </TooltipProvider>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;


