import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { doc, getDoc, setDoc } from "@/servicos/persistencia/firestore";
import { obterFirestore } from "@/biblioteca/firebase";
import type { EntradaDoDicionarioSemantico } from "./tipos";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { registrarMetricaSemantica } from "./metricas";
import {
  COLECAO_DICIONARIO_SEMANTICO,
  COLECAO_DICIONARIO_SEMANTICO_ANTIGA,
} from "@/servicos/persistencia/caminhos";
import { ErroDePersistencia } from "@/servicos/erros/erros";

const WRITE_COOLDOWN_MS = 300_000;

const lastWriteTime = new Map<string, number>();

function entryDoc(fingerprint: string, colecao: string = COLECAO_DICIONARIO_SEMANTICO) {
  return doc(obterFirestore(), colecao, fingerprint);
}

function canWrite(fingerprint: string, _newConfidence: { level: string; score: number }): boolean {
  const lastTime = lastWriteTime.get(fingerprint) ?? 0;
  if (Date.now() - lastTime < WRITE_COOLDOWN_MS) {
    registrarMetricaSemantica("firestore:bloqueio:limite", { fingerprint });
    return false;
  }
  return true;
}

export async function buscarNoFirestore(fingerprint: string): Promise<EntradaDoDicionarioSemantico | null> {
  if (!funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) return null;
  try {
    // Transição da Sprint 16: lê a nova e, sem ela, a antiga — a escrita
    // continua só na nova (atualizarOuInserirNoFirestore).
    const snap = await getDoc(entryDoc(fingerprint));
    if (snap.exists()) return dadosDoDocumento<EntradaDoDicionarioSemantico>(snap);
    const snapAntigo = await getDoc(entryDoc(fingerprint, COLECAO_DICIONARIO_SEMANTICO_ANTIGA));
    if (!snapAntigo.exists()) return null;
    return dadosDoDocumento<EntradaDoDicionarioSemantico>(snapAntigo);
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
    const existing = await getDoc(entryDoc(entrada.canonicalFingerprint));
    if (existing.exists()) {
      const existingData = dadosDoDocumento<EntradaDoDicionarioSemantico>(existing);
      if (existingData.reviewed) {
        registrarMetricaSemantica("firestore:bloqueio:revisado", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (existingData.source === "manual" && entrada.source !== "manual") {
        registrarMetricaSemantica("firestore:bloqueio:manual", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (!canWrite(entrada.canonicalFingerprint, entrada.confidence)) return false;
    } else {
      // Transição: sem entrada nova, a antiga ainda manda nos bloqueios de
      // revisão/manual — senão um PWA novo sobrescreveria o aprendizado.
      const antiga = await getDoc(entryDoc(entrada.canonicalFingerprint, COLECAO_DICIONARIO_SEMANTICO_ANTIGA));
      if (antiga.exists()) {
        const antigaData = dadosDoDocumento<EntradaDoDicionarioSemantico>(antiga);
        if (antigaData.reviewed) return true;
        if (antigaData.source === "manual" && entrada.source !== "manual") return true;
      }
    }

    lastWriteTime.set(entrada.canonicalFingerprint, Date.now());
    await setDoc(entryDoc(entrada.canonicalFingerprint), entrada);
    registrarMetricaSemantica("firestore:atualizar", { fingerprint: entrada.canonicalFingerprint });
    return true;
  } catch (err) {
    registrarMetricaSemantica("firestore:atualizar:erro", { fingerprint: entrada.canonicalFingerprint, error: String(err) });
    return false;
  }
}
