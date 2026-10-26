import { useEffect, useState, useMemo, ReactNode } from "react";
import { onAuthStateChanged, signInAnonymously, User } from "firebase/auth";
import { auth, firebaseEstaConfigurado } from "./firebase";
import { ContextoDeAutenticacao } from "./contextoDeAutenticacao";

export function ProvedorDeAutenticacao({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const uid = user?.uid ?? null;
  const isAuthenticated = user !== null;

  useEffect(() => {
    if (!firebaseEstaConfigurado || !auth) {
      setLoading(false);
      return;
    }

    let estaMontado = true;

    const cancelarInscricao = onAuthStateChanged(auth, (user) => {
      if (!estaMontado) return;
      if (user) {
        setUser(user);
        setLoading(false);
      } else {
        signInAnonymously(auth!)
          .then(({ user }) => {
            if (!estaMontado) return;
            setUser(user);
            setLoading(false);
          })
          .catch(() => { if (estaMontado) setLoading(false); });
      }
    }, () => { if (estaMontado) setLoading(false); });

    return () => { estaMontado = false; cancelarInscricao(); };
  }, []);

  // Value estável: consumo amplo (App inteiro usa useAutenticacao) — sem o
  // memo, cada transição interna de loading re-renderizava a árvore toda.
  const valorDoContexto = useMemo(
    () => ({ user, uid, isAuthenticated, loading }),
    [user, uid, isAuthenticated, loading],
  );

  return (
    <ContextoDeAutenticacao.Provider value={valorDoContexto}>
      {children}
    </ContextoDeAutenticacao.Provider>
  );
}