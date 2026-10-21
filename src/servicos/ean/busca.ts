import { buscarNaCamadaL1PorEan, promoverEntradaParaCamadaL1 } from "@/servicos/semantico/dicionario";
import { buscarNoFirestorePorEan } from "@/servicos/semantico/repositorio";
import { registrarMetricaSemantica } from "@/servicos/semantico/metricas";
import { funcionalidadeEstaAtiva } from "@/servicos/semantico/bandeirasDeFuncionalidade";
import type { EntradaDoDicionarioSemantico } from "@/servicos/semantico/tipos";
import { PADRAO_SOMENTE_DIGITOS } from "./constantes";

/**
 * Procura no dicionário semântico a entrada que registra o EAN informado.
 *
 * A camada L1 é o cache em memória; a L2, o Firestore. Vindo da L2, a entrada
 * volta para o cache.
 */
export async function buscarPorEan(ean: string): Promise<EntradaDoDicionarioSemantico | null> {
  const sanitizado = ean.replace(PADRAO_SOMENTE_DIGITOS, "");
  if (sanitizado.length < 8) return null;

  const naCamadaL1 = buscarNaCamadaL1PorEan(sanitizado);
  if (naCamadaL1) {
    registrarMetricaSemantica("consulta:ean:acerto:l1", { ean: sanitizado });
    return naCamadaL1;
  }

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    const naCamadaL2 = await buscarNoFirestorePorEan(sanitizado);
    if (naCamadaL2) {
      promoverEntradaParaCamadaL1(naCamadaL2);
      registrarMetricaSemantica("consulta:ean:acerto:l2", { ean: sanitizado });
      return naCamadaL2;
    }
  }

  registrarMetricaSemantica("consulta:ean:ausencia", { ean: sanitizado });
  return null;
}
