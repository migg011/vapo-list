/**
 * Recategoriza o dicionário semântico e os mapeamentos de produto já gravados.
 *
 * A categoria é gravada no documento na primeira importação; corrigir o
 * categorizador não retroage sozinho. Estes dois acervos são caches da regra
 * antiga:
 *
 *   - `semanticDictionary` (raiz e, quando existir, por sala): entrada é
 *     localizada pelo fingerprint e devolve a categoria gravada;
 *   - `product_mappings`: mapeamento nome fiscal → nome de exibição+categoria,
 *     cuja categoria sobrepunha a regra na importação.
 *
 * Para cada documento recalcula categoria/rótulo com o categorizador atual a
 * partir do nome JÁ TRANSCRITO (expansão fiscal aplicada) e reescreve o nome
 * somente quando ele ainda é uma transcrição parcial do nome atual
 * (`transcreverNomeGravado`) — nome escolhido pelo usuário fica intacto.
 *
 * COMO RODAR:
 *
 *   npm run recategorizar:dicionario            # simula: mostra o que faria
 *   npm run recategorizar:dicionario:aplicar    # aplica de verdade
 *   npm run recategorizar:dicionario:backup     # só exporta o backup
 *
 * Credenciais: GOOGLE_APPLICATION_CREDENTIALS (ADC) ou a credencial padrão
 * do gcloud. O Admin SDK ignora as rules — por isso o modo padrão é a
 * simulação e o backup com o valor anterior é obrigatório.
 *
 * Ordem recomendada: `reprocessar:nomes` → `recategorizar:itens` →
 * `recategorizar:dicionario` (as três são idempotentes).
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIAS_PADRAO } from "../../src/constantes/categorias";
import { categorizar } from "../../src/servicos/categorizacao/categorizador";
import { formatarNomeFiscalParaLista } from "../../src/servicos/nfce/normalizarNomeDaNfce";
import { transcreverNomeGravado } from "../../src/servicos/nfce/transcreverNomeGravado";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APLICAR = process.argv.includes("--apply");
const SO_BACKUP = process.argv.includes("--backup");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "recategorizacao-do-dicionario");
const COLECAO_SALAS = "salas";
const COLECAO_DICIONARIO_SEMANTICO = "semanticDictionary";
const COLECAO_MAPEAMENTOS_DE_PRODUTO = "product_mappings";
const LIMITE_DE_EXEMPLOS = 15;
const CAMPOS_DO_NOME = ["nomeDeExibicao", "displayName", "nome", "name"] as const;
const CAMPOS_DA_CATEGORIA = ["idDaCategoria", "categoryId"] as const;
const CAMPOS_DO_ROTULO = ["rotuloDaCategoria", "categoryLabel"] as const;

const ROTULO_POR_ID = new Map(CATEGORIAS_PADRAO.map((categoria) => [categoria.id, categoria.name]));

interface AlteracaoDeDicionario {
  caminho: string;
  campo: string;
  antes: unknown;
  depois: unknown;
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

function planejarDocumento(
  caminho: string,
  dados: Record<string, unknown>,
  alteracoes: AlteracaoDeDicionario[],
): void {
  const campoDoNome = CAMPOS_DO_NOME.find((campo) => typeof dados[campo] === "string" && (dados[campo] as string).trim().length > 0);
  if (!campoDoNome) return;
  const nomeAtual = dados[campoDoNome] as string;

  const nomeTranscrito = transcreverNomeGravado(nomeAtual);
  const nomeParaClassificar = nomeTranscrito ?? formatarNomeFiscalParaLista(nomeAtual);
  const novaCategoria = categorizar(nomeParaClassificar).categoryId;
  const novoRotulo = ROTULO_POR_ID.get(novaCategoria) ?? novaCategoria;

  if (nomeTranscrito && nomeTranscrito !== nomeAtual) {
    alteracoes.push({ caminho, campo: campoDoNome, antes: nomeAtual, depois: nomeTranscrito });
  }
  for (const campo of CAMPOS_DA_CATEGORIA) {
    if (typeof dados[campo] !== "string" || dados[campo] === novaCategoria) continue;
    alteracoes.push({ caminho, campo, antes: dados[campo], depois: novaCategoria });
  }
  for (const campo of CAMPOS_DO_ROTULO) {
    if (typeof dados[campo] !== "string" || dados[campo] === novoRotulo) continue;
    alteracoes.push({ caminho, campo, antes: dados[campo], depois: novoRotulo });
  }
}

async function planejarColecao(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  caminhoDaColecao: string,
  alteracoes: AlteracaoDeDicionario[],
): Promise<void> {
  const instantaneo = await db.collection(caminhoDaColecao).get();
  for (const documento of instantaneo.docs) {
    planejarDocumento(documento.ref.path, documento.data() ?? {}, alteracoes);
  }
}

async function escreverBackup(alteracoes: AlteracaoDeDicionario[]): Promise<string> {
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivo = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(arquivo, JSON.stringify(alteracoes, null, 2), "utf8");
  return arquivo;
}

function imprimirExemplos(alteracoes: AlteracaoDeDicionario[]): void {
  for (const alteracao of alteracoes.slice(0, LIMITE_DE_EXEMPLOS)) {
    console.log(`  ${alteracao.caminho} [${alteracao.campo}]`);
    console.log(`    antes:  ${JSON.stringify(alteracao.antes)?.slice(0, 140)}`);
    console.log(`    depois: ${JSON.stringify(alteracao.depois)?.slice(0, 140)}`);
  }
  if (alteracoes.length > LIMITE_DE_EXEMPLOS) {
    console.log(`  ... e mais ${alteracoes.length - LIMITE_DE_EXEMPLOS} alteração(ões).`);
  }
}

async function aplicarAlteracoes(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  alteracoes: AlteracaoDeDicionario[],
): Promise<void> {
  for (const alteracao of alteracoes) {
    await db.doc(alteracao.caminho).update({ [alteracao.campo]: alteracao.depois });
  }
}

async function main(): Promise<void> {
  console.log(APLICAR ? "MODO APLICAÇÃO." : "MODO SIMULAÇÃO (nada é gravado). Use --apply para gravar.");

  const db = await carregarAdmin();
  const alteracoes: AlteracaoDeDicionario[] = [];

  await planejarColecao(db, COLECAO_DICIONARIO_SEMANTICO, alteracoes);
  await planejarColecao(db, COLECAO_MAPEAMENTOS_DE_PRODUTO, alteracoes);

  // Dicionários por sala, quando existirem (a sala principal usa o global).
  const salas = await db.collection(COLECAO_SALAS).get();
  for (const sala of salas.docs) {
    await planejarColecao(db, `${COLECAO_SALAS}/${sala.id}/${COLECAO_DICIONARIO_SEMANTICO}`, alteracoes);
  }

  const arquivoDoBackup = await escreverBackup(alteracoes);
  console.log(`\n${alteracoes.length} campo(s) do dicionário a reprocessar.`);
  console.log(`Backup do valor anterior em: ${arquivoDoBackup}`);

  if (alteracoes.length > 0) imprimirExemplos(alteracoes);

  if (SO_BACKUP) {
    console.log("Só o backup foi pedido. Nada foi gravado.");
    return;
  }

  if (!APLICAR) {
    console.log("\nSimulação: rode com --apply para gravar.");
    return;
  }

  await aplicarAlteracoes(db, alteracoes);
  console.log(`\n${alteracoes.length} campo(s) atualizado(s).`);
}

main().catch((erro) => {
  console.error("Falha ao recategorizar o dicionário:", erro);
  process.exitCode = 1;
});
