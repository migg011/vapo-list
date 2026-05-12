/**
 * authProvider.ts
 *
 * Centraliza a autenticação anônima do Firebase.
 * NÃO inicializa autenticação automaticamente. Apenas fornece meios de login quando solicitado.
 */

import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import {
  onAuthStateChanged,
  signInAnonymously,
  signOut,
  User,
  getAuth,
} from "firebase/auth";
import { isFirebaseConfigured } from "./firebase";

interface AuthContextType {
  user: User | null;
  uid: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  initialize: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_STORAGE_KEY = "firebase_anon_user_id";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [initialized, setInitialized] = useState(false);

  const uid = user?.uid ?? null;
  const isAuthenticated = user !== null;

  const initialize = async () => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }
    if (initialized) return;

    setLoading(true);
    try {
      const auth = getAuth();
      const storedUid = localStorage.getItem(AUTH_STORAGE_KEY);
      
      if (storedUid) {
        setUser({ uid: storedUid } as User);
        setLoading(false);
        setInitialized(true);
        return;
      }

      const result = await signInAnonymously(auth);
      if (result.user) {
        setUser(result.user);
        localStorage.setItem(AUTH_STORAGE_KEY, result.user.uid);
        setInitialized(true);
      }
    } catch {
      // Silent error - continue without auth
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!user) return;
    try {
      await signOut(getAuth());
    } catch {
      // Silent
    } finally {
      setUser(null);
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  };

  useEffect(() => {
    // Only set initialized to true without DoS auth
    setInitialized(true);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        uid,
        isAuthenticated,
        loading,
        initialize,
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