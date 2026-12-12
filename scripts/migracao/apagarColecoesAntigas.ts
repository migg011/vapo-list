/**
 * Apaga os documentos das coleções ANTIGAS da janela de migração (Sprint 18).
 *
 *   salas/{sala}/items            (as novas `itens` já foram populadas na Sprint 16)
 *   product_mappings/{chave}      (-> mapeamentosProduto)
 *   semanticDictionary/{fp}       (-> dicionarioSemantico)
 *
 * Ordem segura: as rules estreitadas já foram deployadas (escrita nas
 * antigas negada), então nada novo entra por lá. Este script primeiro
 * exporta TODOS os documentos antigos para `backup/colecoes-antigas/`
 * (rollback = recopiar), e só com --apply apaga em lotes.
 *
 * COMO RODAR:
 *
 *   npm run apagar:colecoes-antigas           # simula: conta e exporta o backup
 *   npm run apagar:colecoes-antigas:aplicar   # apaga de verdade (backup antes)
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APLICAR = process.argv.includes("--apply");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "colecoes-antigas");
const COLECAO_SALAS = "salas";
const TAMANHO_DO_LOTE = 400;

async function carregarAdmin() {
  const { initializeApp, applicationDefault, getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID ?? "smartshoppinglist-efc2f",
    });
  }
  return getFirestore();
}

type Banco = Awaited<ReturnType<typeof carregarAdmin>>;

interface DocumentoAntigo {
  caminho: string;
  dados: Record<string, unknown>;
}

async function coletarDocumentos(db: Banco, caminhoDaColecao: string, destino: DocumentoAntigo[]): Promise<void> {
  const instantaneo = await db.collection(caminhoDaColecao).get();
  for (const documento of instantaneo.docs) {
    destino.push({ caminho: documento.ref.path, dados: documento.data() ?? {} });
  }
}

async function main(): Promise<void> {
  console.log(APLICAR ? "MODO APLICAÇÃO." : "MODO SIMULAÇÃO (nada é apagado). Use --apply para apagar.");
  const db = await carregarAdmin();

  const documentos: DocumentoAntigo[] = [];
  const salas = await db.collection(COLECAO_SALAS).get();
  for (const sala of salas.docs) {
    await coletarDocumentos(db, `${COLECAO_SALAS}/${sala.id}/items`, documentos);
  }
  await coletarDocumentos(db, "product_mappings", documentos);
  await coletarDocumentos(db, "semanticDictionary", documentos);

  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivoDoBackup = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(arquivoDoBackup, JSON.stringify(documentos, null, 2), "utf8");

  const porColecao = new Map<string, number>();
  for (const documento of documentos) {
    const chave = documento.caminho.includes("/items/") ? "items"
      : documento.caminho.startsWith("product_mappings") ? "product_mappings"
      : "semanticDictionary";
    porColecao.set(chave, (porColecao.get(chave) ?? 0) + 1);
  }
  console.log(`\n${documentos.length} documento(s) nas coleções antigas: ${JSON.stringify(Object.fromEntries(porColecao))}.`);
  console.log(`Backup completo em: ${arquivoDoBackup}`);

  if (!APLICAR) {
    console.log("\nSimulação: rode com --apply para apagar.");
    return;
  }

  for (let indice = 0; indice < documentos.length; indice += TAMANHO_DO_LOTE) {
    const lote = db.batch();
    for (const documento of documentos.slice(indice, indice + TAMANHO_DO_LOTE)) {
      lote.delete(db.doc(documento.caminho));
    }
    await lote.commit();
  }
  console.log(`\n${documentos.length} documento(s) apagado(s). Coleções novas intactas.`);
}

main().catch((erro) => {
  console.error("Falha ao apagar as coleções antigas:", erro);
  process.exitCode = 1;
});
