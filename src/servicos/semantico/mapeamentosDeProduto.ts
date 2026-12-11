import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { collection, doc, getDoc, setDoc } from "@/servicos/persistencia/firestore";
import { obterFirestore } from "@/biblioteca/firebase";
import { removerAcentos } from "./utilitariosDeTexto";
import { PALAVRAS_DE_PARADA, TOKENS_DE_RUIDO, MAPEAMENTO_DE_UNIDADES } from "./constantes";
import {
  COLECAO_MAPEAMENTOS_DE_PRODUTO,
  COLECAO_MAPEAMENTOS_DE_PRODUTO_ANTIGA,
} from "@/servicos/persistencia/caminhos";
import { ErroDePersistencia } from "@/servicos/erros/erros";

function cleanTokens(rawName: string): string[] {
  if (!rawName) return [];
  return removerAcentos(rawName.toLowerCase())
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !PALAVRAS_DE_PARADA.has(t) && !TOKENS_DE_RUIDO.has(t) && !MAPEAMENTO_DE_UNIDADES[t])
    .filter((t) => t.length >= 2);
}

export function gerarChave(rawName: string): string {
  return cleanTokens(rawName).join(" ").toUpperCase();
}

export function gerarChaveOrdenada(rawName: string): string {
  return cleanTokens(rawName).sort().join(" ").toUpperCase();
}

function mappingRef(chave: string, colecao: string = COLECAO_MAPEAMENTOS_DE_PRODUTO) {
  const db = obterFirestore();
  return doc(collection(db, colecao), chave);
}

export interface MapeamentoDeProduto {
  displayName: string;
  categoryId?: string;
  categoryLabel?: string;
}

export async function obterMapeamentoDeProduto(
  rawName: string
): Promise<MapeamentoDeProduto | null> {
  const chave = gerarChave(rawName);
  const ref = mappingRef(chave);
  try {
    // Transição da Sprint 16: a escrita vai para a coleção nova, mas um
    // mapeamento que só existe na antiga (PWA antigo) continua valendo —
    // ordem: nova (chave, ordenada), antiga (chave, ordenada).
    const sortedKey = gerarChaveOrdenada(rawName);
    const candidatos = [
      mappingRef(chave),
      ...(sortedKey !== chave ? [mappingRef(sortedKey)] : []),
      mappingRef(chave, COLECAO_MAPEAMENTOS_DE_PRODUTO_ANTIGA),
      ...(sortedKey !== chave ? [mappingRef(sortedKey, COLECAO_MAPEAMENTOS_DE_PRODUTO_ANTIGA)] : []),
    ];
    for (const candidato of candidatos) {
      const snap = await getDoc(candidato);
      if (snap.exists()) {
        const data = dadosDoDocumento(snap);
        return {
          displayName: data.displayName as string,
          categoryId: data.categoryId as string | undefined,
          categoryLabel: data.categoryLabel as string | undefined,
        };
      }
    }
    return null;
  } catch (error) {
    console.error("[MapeamentosDeProduto] Erro ao buscar o mapeamento:", ref.path, error);
    // A falha nao pode virar "nao existe": o dominio precisa distinguir o
    // mapeamento ausente da consulta que nao deu certo.
    throw new ErroDePersistencia(`Falha ao consultar o mapeamento de produto (${rawName}).`, error);
  }
}

/** Configuração única da gravação (§4: objeto tipado em vez de 4 argumentos). */
export interface DadosDoMapeamentoDeProduto {
  nomeBruto: string;
  nomeDeExibicao: string;
  idDaCategoria?: string;
  rotuloDaCategoria?: string;
}

export async function salvarMapeamentoDeProduto({
  nomeBruto,
  nomeDeExibicao,
  idDaCategoria,
  rotuloDaCategoria,
}: DadosDoMapeamentoDeProduto): Promise<void> {
  if (!nomeBruto || !nomeDeExibicao) return;
  const chave = gerarChave(nomeBruto);
  if (chave === gerarChave(nomeDeExibicao)) return;
  const ref = mappingRef(chave);
  try {
    const carga: Record<string, unknown> = { displayName: nomeDeExibicao, updatedAt: Date.now() };
    if (idDaCategoria) carga.categoryId = idDaCategoria;
    if (rotuloDaCategoria) carga.categoryLabel = rotuloDaCategoria;
    await setDoc(ref, carga);
  } catch (error) {
    console.error("[MapeamentosDeProduto] Falha ao salvar o mapeamento:", ref.path, error);
    if (error instanceof Error && error.message.includes("permission-denied")) {
      console.warn(
        "[MapeamentosDeProduto] Regras de segurança necessárias para a coleção raiz 'product_mappings':\n" +
        "  match /product_mappings/{docId} {\n" +
        "    allow read, write: if isAuthenticated();\n" +
        "  }"
      );
    }
    throw new ErroDePersistencia(`Falha ao salvar o mapeamento de produto (${nomeBruto}).`, error);
  }
}
