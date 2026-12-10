/**
 * Remove UMA categoria da lista de categorias do documento da sala.
 *
 * A consolidação de categorias duplicadas por nome (Sprint 10) resolveu a
 * tela, mas o array gravado continua com a entrada duplicada. Este script
 * remove apenas a entrada da lista — itens que apontam para o id removido
 * NÃO são tocados (a consolidação em memória continua resolvendo a exibição).
 *
 * COMO RODAR:
 *
 *   npm run remover:categoria -- --sala 8PHE-SW42 --categoria frios            # simula
 *   npm run remover:categoria -- --sala 8PHE-SW42 --categoria frios --apply    # aplica
 *
 * O Admin SDK ignora as rules — por isso o modo padrão é a simulação e o
 * backup com o array anterior é obrigatório.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APLICAR = process.argv.includes("--apply");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "remocao-de-categoria");
const CAMPOS_DAS_CATEGORIAS = ["categorias", "categories", "categoriasPersonalizadas", "customCategories"] as const;

function lerArgumento(nome: string): string | null {
  const indice = process.argv.indexOf(nome);
  return indice >= 0 ? process.argv[indice + 1] ?? null : null;
}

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

interface AlteracaoDeCategoria {
  caminho: string;
  campo: string;
  antes: unknown;
  depois: unknown;
}

function idDaEntrada(entrada: unknown): string | null {
  if (!entrada || typeof entrada !== "object") return null;
  const id = (entrada as Record<string, unknown>).id;
  return typeof id === "string" ? id : null;
}

async function main(): Promise<void> {
  const idDaSala = lerArgumento("--sala");
  const idDaCategoria = lerArgumento("--categoria");
  if (!idDaSala || !idDaCategoria) {
    throw new Error("Uso: --sala <id> --categoria <id> [--apply]");
  }
  console.log(APLICAR ? "MODO APLICAÇÃO." : "MODO SIMULAÇÃO (nada é gravado). Use --apply para gravar.");

  const db = await carregarAdmin();
  const referencia = db.doc(`salas/${idDaSala}`);
  const documento = await referencia.get();
  if (!documento.exists) throw new Error(`Sala ${idDaSala} não encontrada.`);
  const dados = documento.data() ?? {};

  const alteracoes: AlteracaoDeCategoria[] = [];
  for (const campo of CAMPOS_DAS_CATEGORIAS) {
    const valor = dados[campo];
    if (!Array.isArray(valor)) continue;
    const filtradas = valor.filter((entrada) => idDaEntrada(entrada) !== idDaCategoria);
    if (filtradas.length === valor.length) continue;
    alteracoes.push({ caminho: referencia.path, campo, antes: valor, depois: filtradas });
  }

  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivoDoBackup = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(arquivoDoBackup, JSON.stringify(alteracoes, null, 2), "utf8");

  console.log(`\n${alteracoes.length} campo(s) de categoria a atualizar.`);
  console.log(`Backup do valor anterior em: ${arquivoDoBackup}`);
  for (const alteracao of alteracoes) {
    console.log(`  ${alteracao.caminho} [${alteracao.campo}]`);
    console.log(`    antes:  ${JSON.stringify(alteracao.antes)}`);
    console.log(`    depois: ${JSON.stringify(alteracao.depois)}`);
  }

  if (!alteracoes.length) {
    console.log("Nada a remover.");
    return;
  }
  if (!APLICAR) {
    console.log("\nSimulação: rode com --apply para gravar.");
    return;
  }

  for (const alteracao of alteracoes) {
    await referencia.update({ [alteracao.campo]: alteracao.depois });
  }
  console.log(`\n${alteracoes.length} campo(s) atualizado(s). Itens não foram tocados.`);
}

main().catch((erro) => {
  console.error("Falha ao remover a categoria da sala:", erro);
  process.exitCode = 1;
});
