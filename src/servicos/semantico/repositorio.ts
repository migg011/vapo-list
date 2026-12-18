import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { doc, getDoc, setDoc } from "@/servicos/persistencia/firestore";
import { obterFirestore } from "@/biblioteca/firebase";
import type { EntradaDoDicionarioSemantico } from "./tipos";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { registrarMetricaSemantica } from "./metricas";
import { COLECAO_DICIONARIO_SEMANTICO } from "@/servicos/persistencia/caminhos";
import { ErroDePersistencia } from "@/servicos/erros/erros";

const INTERVALO_MINIMO_ENTRE_GRAVACOES_MS = 300_000;

const instanteDaUltimaEscrita = new Map<string, number>();

function documentoDaEntrada(fingerprint: string) {
  return doc(obterFirestore(), COLECAO_DICIONARIO_SEMANTICO, fingerprint);
}

function podeEscrever(fingerprint: string): boolean {
  const ultimoInstante = instanteDaUltimaEscrita.get(fingerprint) ?? 0;
  if (Date.now() - ultimoInstante < INTERVALO_MINIMO_ENTRE_GRAVACOES_MS) {
    registrarMetricaSemantica("firestore:bloqueio:limite", { fingerprint });
    return false;
  }
  return true;
}

export async function buscarNoFirestore(fingerprint: string): Promise<EntradaDoDicionarioSemantico | null> {
  if (!funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) return null;
  try {
    const snap = await getDoc(documentoDaEntrada(fingerprint));
    if (!snap.exists()) return null;
    return dadosDoDocumento<EntradaDoDicionarioSemantico>(snap);
  } catch (err) {
    registrarMetricaSemantica("firestore:consulta:erro", { fingerprint, error: String(err) });
    // A falha nao pode virar "nao existe": o dominio precisa distinguir o
    // dicionario vazio da consulta que nao deu certo.
    throw new ErroDePersistencia(`Falha ao consultar o dicionário semântico (${fingerprint}).`, err);
  }
}

export async function atualizarOuInserirNoFirestore(entrada: EntradaDoDicionarioSemantico): Promise<boolean> {
  if (!funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) return false;
  try {
    const existente = await getDoc(documentoDaEntrada(entrada.canonicalFingerprint));
    if (existente.exists()) {
      const dadosExistentes = dadosDoDocumento<EntradaDoDicionarioSemantico>(existente);
      if (dadosExistentes.reviewed) {
        registrarMetricaSemantica("firestore:bloqueio:revisado", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (dadosExistentes.source === "manual" && entrada.source !== "manual") {
        registrarMetricaSemantica("firestore:bloqueio:manual", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (!podeEscrever(entrada.canonicalFingerprint)) return false;
    }

    instanteDaUltimaEscrita.set(entrada.canonicalFingerprint, Date.now());
    await setDoc(documentoDaEntrada(entrada.canonicalFingerprint), entrada);
    registrarMetricaSemantica("firestore:atualizar", { fingerprint: entrada.canonicalFingerprint });
    return true;
  } catch (err) {
    registrarMetricaSemantica("firestore:atualizar:erro", { fingerprint: entrada.canonicalFingerprint, error: String(err) });
    return false;
  }
}
