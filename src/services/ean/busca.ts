import { buscarNaCamadaL1PorEan, promoverEntradaParaCamadaL1 } from "@/services/semantico/dicionario";
import { buscarNoFirestorePorEan } from "@/services/semantico/repositorio";
import { registrarMetricaSemantica } from "@/services/semantico/metricas";
import { funcionalidadeEstaAtiva } from "@/services/semantico/bandeirasDeFuncionalidade";
import type { EntradaDoDicionarioSemantico } from "@/services/semantico/tipos";
import { PADRAO_SOMENTE_DIGITOS } from "./constantes";

/**
 * Procura no dicionário semântico a entrada que registra o EAN informado.
 *
 * Percorre a camada L1 (cache em memória) e, se a funcionalidade do dicionário
 * no Firestore estiver ativa, a camada L2 — trazendo a entrada de volta para
 * o cache em memória quando vem do Firestore.
 */
export async function buscarPorEan(ean: string): Promise<EntradaDoDicionarioSemantico | null> {
  const sanitizado = ean.replace(PADRAO_SOMENTE_DIGITOS, "");
  if (sanitizado.length < 8) return null;

  const naCamadaL1 = buscarNaCamadaL1PorEan(sanitizado);
  if (naCamadaL1) {
    registrarMetricaSemantica("lookup:ean:hit:l1", { ean: sanitizado });
    return naCamadaL1;
  }

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    const naCamadaL2 = await buscarNoFirestorePorEan(sanitizado);
    if (naCamadaL2) {
      promoverEntradaParaCamadaL1(naCamadaL2);
      registrarMetricaSemantica("lookup:ean:hit:l2", { ean: sanitizado });
      return naCamadaL2;
    }
  }

  registrarMetricaSemantica("lookup:ean:miss", { ean: sanitizado });
  return null;
}
