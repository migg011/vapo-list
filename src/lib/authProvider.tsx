/**
 * authProvider.ts
 *
 * Centraliza a autenticação anônima do Firebase.
 * Garante que todos os fluxos e operações tenham um usuário autenticado.
 */

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import {
  onAuthStateChanged,
  signInAnonymously,
  signOut,
  User,
  AuthError,
} from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured } from "./firebase";

interface AuthContextType {
  user: User | null;
  uid: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_STORAGE_KEY = "firebase_anon_user_id";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const uid = user?.uid ?? null;
  const isAuthenticated = user !== null;

  // Inicializa o auth apenas se Firebase estiver configurado
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      console.warn("Firebase não configurado - autenticação desativada");
      return;
    }

    const auth = getFirebaseAuth();
    let isMounted = true;

    // Tentar restaurar usuário do localStorage
    const storedUid = localStorage.getItem(AUTH_STORAGE_KEY);
    if (storedUid) {
      setUser({ uid: storedUid } as User);
      setLoading(false);
    }

    // Monitora o estado de autenticação
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        if (!isMounted) return;

        if (user) {
          setUser(user);
          localStorage.setItem(AUTH_STORAGE_KEY, user.uid);
          setLoading(false);
        } else {
          // Não autenticado → tentar login anônimo
          signInAnonymously(auth)
            .then(({ user }) => {
              if (!isMounted) return;
              setUser(user);
              localStorage.setItem(AUTH_STORAGE_KEY, user.uid);
              setLoading(false);
            })
            .catch((err: AuthError) => {
              if (!isMounted) return;
              console.error("Login anônimo falhou:", err);
              setLoading(false);
            });
        }
      },
      (err) => {
        if (!isMounted) return;
        console.error("Erro monitorando autenticação:", err);
        setLoading(false);
      },
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const signIn = async () => {
    if (!isFirebaseConfigured) {
      console.warn("Firebase não configurado - não é possível fazer login");
      return;
    }

    const auth = getFirebaseAuth();
    await signInAnonymously(auth)
      .then(({ user }) => {
        setUser(user);
        localStorage.setItem(AUTH_STORAGE_KEY, user.uid);
      })
      .catch((err) => {
        console.error("Login anônimo falhou:", err);
      });
  };

  const handleSignOut = async () => {
    if (!isFirebaseConfigured) {
      console.warn("Firebase não configurado - não é possível fazer logout");
      return;
    }

    const auth = getFirebaseAuth();
    await signOut(auth)
      .then(() => {
        setUser(null);
        localStorage.removeItem(AUTH_STORAGE_KEY);
      })
      .catch((err) => {
        console.error("Logout falhou:", err);
      });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        uid,
        isAuthenticated,
        loading,
        signIn,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider");
  }
  return context;
}
