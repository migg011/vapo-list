import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, signInAnonymously, User } from "firebase/auth";
import { auth, isFirebaseConfigured } from "./firebase";

interface AuthContextType {
  user: User | null;
  uid: string | null;
  isAuthenticated: boolean;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const uid = user?.uid ?? null;
  const isAuthenticated = user !== null;

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!isMounted) return;
      if (user) {
        setUser(user);
        setLoading(false);
      } else {
        signInAnonymously(auth)
          .then(({ user }) => {
            if (!isMounted) return;
            setUser(user);
            setLoading(false);
          })
          .catch(() => { if (isMounted) setLoading(false); });
      }
    }, () => { if (isMounted) setLoading(false); });

    return () => { isMounted = false; unsubscribe(); };
  }, []);

  return (
    <AuthContext.Provider value={{ user, uid, isAuthenticated, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return context;
}