import { useContext } from "react";
import { ContextoDeAutenticacao } from "./contextoDeAutenticacao";

export function useAutenticacao() {
  const context = useContext(ContextoDeAutenticacao);
  if (!context) throw new Error("useAutenticacao deve ser usado dentro de ProvedorDeAutenticacao");
  return context;
}