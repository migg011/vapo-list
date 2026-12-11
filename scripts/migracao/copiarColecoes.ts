/**
 * Copia os documentos das coleções antigas para as novas (Sprint 16).
 *
 *   salas/{sala}/items            -> salas/{sala}/itens
 *   product_mappings/{chave}      -> mapeamentosProduto/{chave}
 *   semanticDictionary/{fp}       -> dicionarioSemantico/{fp}
 *
 * A cópia é idempotente e conservadora: documento de destino só é criado ou
 * quando não existe, ou quando a origem é mais recente (itens: maior
 * `versaoDeEdicao`/`editVersion`; coleções da raiz: maior
 * `atualizadoEm`/`updatedAt`). Nada é apagado da origem — a remoção do
 * esquema antigo das rules e a leitura só-na-nova são fase posterior.
 *
 * Esta é a primeira metade da troca de coleções: primeiro os dados estão
 * nos dois lugares, depois o app passa a escrever nas novas lendo as duas
 * durante a transição (um PWA antigo em cache lê a antiga e não quebra).
 *
 * COMO RODAR:
 *
 *   npm run copiar:colecoes            # simula: mostra o que faria
 *   npm run copiar:colecoes:aplicar    # aplica de verdade
 *   npm run copiar:colecoes -- --sala ID
 *
 * Credenciais: GOOGLE_APPLICATION_CREDENTIALS ou ADC do gcloud. O Admin SDK
 * ignora as rules — modo padrão é simulação e o backup do destino anterior
 * é obrigatório.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APLICAR = process.argv.includes("--apply");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "copia-de-colecoes");
const COLECAO_SALAS = "salas";

interface AlteracaoDeCopia {
  destino: string;
  origem: string;
  antes: unknown;
  depois: unknown;
}

function lerSalaEspecifica(): string | null {
  const indice = process.argv.indexOf("--sala");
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

type Banco = Awaited<ReturnType<typeof carregarAdmin>>;

function numeroDoCampo(dados: Record<string, unknown>, campos: readonly string[]): number {
  for (const campo of campos) {
    const valor = dados[campo];
    if (typeof valor === "number" && Number.isFinite(valor)) return valor;
    if (valor && typeof valor === "object" && "_seconds" in (valor as Record<string, unknown>)) {
      return Number((valor as { _seconds: unknown })._seconds) * 1000;
    }
  }
  return 0;
}

async function planejarCopia(
  db: Banco,
  caminhoOrigem: string,
  caminhoDestino: string,
  camposDeVersao: readonly string[],
  alteracoes: AlteracaoDeCopia[],
): Promise<void> {
  const origem = await db.doc(caminhoOrigem).get();
  if (!origem.exists) return;
  const destino = await db.doc(caminhoDestino).get();

  const dadosOrigem = origem.data() ?? {};
  if (destino.exists) {
    const versaoOrigem = numeroDoCampo(dadosOrigem, camposDeVersao);
    const versaoDestino = numeroDoCampo(destino.data() ?? {}, camposDeVersao);
    if (versaoOrigem <= versaoDestino) return;
  }

  alteracoes.push({
    destino: caminhoDestino,
    origem: caminhoOrigem,
    antes: destino.exists ? destino.data() ?? null : null,
    depois: dadosOrigem,
  });
}

async function planejarColecao(
  db: Banco,
  caminhoDaColecaoOrigem: string,
  caminhoDaColecaoDestino: string,
  camposDeVersao: readonly string[],
  alteracoes: AlteracaoDeCopia[],
): Promise<void> {
  const instantaneo = await db.collection(caminhoDaColecaoOrigem).get();
  for (const documento of instantaneo.docs) {
    await planejarCopia(
      db,
      documento.ref.path,
      `${caminhoDaColecaoDestino}/${documento.id}`,
      camposDeVersao,
      alteracoes,
    );
  }
}

async function main(): Promise<void> {
  console.log(APLICAR ? "MODO APLICAÇÃO." : "MODO SIMULAÇÃO (nada é gravado). Use --apply para gravar.");
  const db = await carregarAdmin();
  const alteracoes: AlteracaoDeCopia[] = [];

  const salaEspecifica = lerSalaEspecifica();
  const salas = salaEspecifica
    ? [await db.collection(COLECAO_SALAS).doc(salaEspecifica).get()]
    : (await db.collection(COLECAO_SALAS).get()).docs;

  for (const sala of salas) {
    if (!sala.exists) continue;
    await planejarColecao(
      db,
      `${COLECAO_SALAS}/${sala.id}/items`,
      `${COLECAO_SALAS}/${sala.id}/itens`,
      ["versaoDeEdicao", "editVersion"],
      alteracoes,
    );
  }

  await planejarColecao(db, "product_mappings", "mapeamentosProduto", ["atualizadoEm", "updatedAt"], alteracoes);
  await planejarColecao(db, "semanticDictionary", "dicionarioSemantico", ["atualizadoEm", "updatedAt"], alteracoes);

  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivoDoBackup = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(arquivoDoBackup, JSON.stringify(alteracoes, null, 2), "utf8");

  const porOrigem = new Map<string, number>();
  for (const alteracao of alteracoes) {
    const chave = alteracao.origem.includes("/items/") ? "items"
      : alteracao.origem.startsWith("product_mappings") ? "product_mappings"
      : "semanticDictionary";
    porOrigem.set(chave, (porOrigem.get(chave) ?? 0) + 1);
  }
  console.log(`\n${alteracoes.length} documento(s) a copiar: ${JSON.stringify(Object.fromEntries(porOrigem))}.`);
  console.log(`Backup do destino anterior em: ${arquivoDoBackup}`);

  if (!APLICAR) {
    console.log("\nSimulação: rode com --apply para gravar.");
    return;
  }

  for (const alteracao of alteracoes) {
    await db.doc(alteracao.destino).set(alteracao.depois);
  }
  console.log(`\n${alteracoes.length} documento(s) copiado(s). Origens intactas.`);
}

main().catch((erro) => {
  console.error("Falha ao copiar as coleções:", erro);
  process.exitCode = 1;
});
