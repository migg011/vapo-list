import { createContext } from "react";
import { User } from "firebase/auth";

interface TipoDoContextoDeAutenticacao {
  user: User | null;
  uid: string | null;
  isAuthenticated: boolean;
  loading: boolean;
}

export const ContextoDeAutenticacao = createContext<TipoDoContextoDeAutenticacao | undefined>(undefined);
