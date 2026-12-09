/**
 * Reprocessa os nomes já gravados nas salas com a transcrição fiscal atual.
 *
 * A transcrição roda na importação, mas salas antigas guardaram o nome fiscal
 * abreviado (ou uma transcrição de uma versão anterior do dicionário). Este
 * script reescreve APENAS nomes que ainda são uma versão parcial do nome
 * transcrito — nome escolhido pelo usuário e nome já transcrito ficam
 * intactos (a regra mora em `transcreverNomeGravado`, coberta por teste).
 *
 * Alvos:
 *   - itens da lista viva que vieram de uma nota (`rawName`, id `nfce-` ou
 *     `originId`/`idDeOrigem` de impulso) — item digitado à mão não é tocado;
 *   - o snapshot de itens de cada mês (`historico/{AAAA-MM}/itens`), inclusive
 *     as linhas fiscais com id `nfce-*`;
 *   - `historico/{AAAA-MM}/notasFiscais[].itens`, quando existir.
 *
 * Nomes planejados (`listaUtilizada`) e apelidos não são tocados.
 *
 * USO (com as credenciais do Admin SDK):
 *
 *   npm run reprocessar:nomes                # simula: mostra o que faria
 *   npm run reprocessar:nomes:aplicar        # aplica de verdade
 *   npm run reprocessar:nomes:backup         # só exporta o backup
 *   npm run reprocessar:nomes -- --sala ID   # restringe a uma sala
 *
 * Credenciais:
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json
 * ou a credencial padrão do gcloud (`gcloud auth application-default login`).
 *
 * O script usa o Admin SDK, que ignora as rules — por isso o backup com o
 * valor anterior de cada campo é obrigatório e o modo padrão é a simulação.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COLECAO_DE_ITENS } from "../../src/servicos/persistencia/esquema";
import { transcreverNomeGravado } from "../../src/servicos/nfce/transcreverNomeGravado";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APLICAR = process.argv.includes("--apply");
const SO_BACKUP = process.argv.includes("--backup");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "reprocessamento-de-nomes");
const COLECAO_SALAS = "salas";
const COLECAO_HISTORICO = "historico";
const LIMITE_DE_EXEMPLOS = 10;
const CAMPOS_DO_NOME = ["nome", "name"] as const;
const CAMPOS_DOS_ITENS_DO_HISTORICO = ["itens", "items"] as const;
const CAMPOS_DE_ORIGEM_DE_IMPULSO = ["originId", "idDeOrigem"] as const;

interface AlteracaoDeNome {
  caminho: string;
  campo: string;
  antes: unknown;
  depois: unknown;
}

function lerSalaEspecifica(): string | null {
  const indice = process.argv.indexOf("--sala");
  if (indice < 0) return null;
  return process.argv[indice + 1] ?? null;
}

async function carregarAdmin() {
  const { initializeApp, applicationDefault, getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");

  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID,
    });
  }
  return getFirestore();
}

/** O nome pode estar no schema novo (`nome`) ou no antigo (`name`). */
function campoDoNome(dados: Record<string, unknown>): "nome" | "name" | null {
  for (const campo of CAMPOS_DO_NOME) {
    if (typeof dados[campo] === "string") return campo;
  }
  return null;
}

function nomeBrutoDoItem(dados: Record<string, unknown>): string | undefined {
  return typeof dados.rawName === "string" && dados.rawName.trim().length > 0
    ? dados.rawName
    : undefined;
}

function veioDeNotaFiscal(idDoDocumento: string, dados: Record<string, unknown>): boolean {
  if (nomeBrutoDoItem(dados) !== undefined) return true;
  if (idDoDocumento.startsWith("nfce-")) return true;
  for (const campo of CAMPOS_DE_ORIGEM_DE_IMPULSO) {
    const valor = dados[campo];
    if (typeof valor === "string" && valor.startsWith("impulso-")) return true;
  }
  return false;
}

async function planejarItensDaSala(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  idDaSala: string,
  alteracoes: AlteracaoDeNome[],
): Promise<void> {
  const caminhosLidos = new Set<string>();

  for (const nomeDaColecao of [COLECAO_DE_ITENS.novo, COLECAO_DE_ITENS.antigo]) {
    const instantaneo = await db
      .collection(COLECAO_SALAS)
      .doc(idDaSala)
      .collection(nomeDaColecao)
      .get();

    for (const documento of instantaneo.docs) {
      if (caminhosLidos.has(documento.ref.path)) continue;
      caminhosLidos.add(documento.ref.path);

      const dados = documento.data() ?? {};
      const campo = campoDoNome(dados);
      if (!campo) continue;
      if (!veioDeNotaFiscal(documento.id, dados)) continue;

      const nomeAtual = dados[campo] as string;
      const transcrito = transcreverNomeGravado(nomeAtual, nomeBrutoDoItem(dados));
      if (!transcrito) continue;

      alteracoes.push({
        caminho: documento.ref.path,
        campo,
        antes: nomeAtual,
        depois: transcrito,
      });
    }
  }
}

/**
 * Transcreve o nome de cada item de uma lista congelada.
 * Devolve a lista nova ou `null` quando nenhum item muda.
 */
function transcreverItens(
  itens: readonly unknown[],
): { itens: unknown[]; mudou: boolean } {
  let mudou = false;

  const transcritos = itens.map((item) => {
    if (!item || typeof item !== "object") return item;
    const registro = item as Record<string, unknown>;
    const campo = campoDoNome(registro);
    if (!campo) return item;

    const nomeAtual = registro[campo] as string;
    const transcrito = transcreverNomeGravado(nomeAtual);
    if (!transcrito) return item;

    mudou = true;
    return { ...registro, [campo]: transcrito };
  });

  return { itens: transcritos, mudou };
}

async function planejarNotasDoHistorico(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  idDaSala: string,
  alteracoes: AlteracaoDeNome[],
): Promise<void> {
  const historicos = await db
    .collection(COLECAO_SALAS)
    .doc(idDaSala)
    .collection(COLECAO_HISTORICO)
    .get();

  for (const documento of historicos.docs) {
    const dados = documento.data() ?? {};

    for (const campoDosItens of CAMPOS_DOS_ITENS_DO_HISTORICO) {
      const itens = dados[campoDosItens];
      if (!Array.isArray(itens)) continue;

      const { itens: transcritos, mudou } = transcreverItens(itens);
      if (!mudou) continue;

      alteracoes.push({
        caminho: documento.ref.path,
        campo: campoDosItens,
        antes: itens,
        depois: transcritos,
      });
    }

    const notas = dados.notasFiscais;
    if (!Array.isArray(notas)) continue;

    // O campo inteiro é regravado de uma vez: o Firestore NÃO aceita field
    // path com índice de array (`notasFiscais.0.itens` vira um MAPA
    // {"0": {itens}} e apaga os metadados das notas — incidente de 09/12/2026).
    let notasMudaram = false;
    const novasNotas = notas.map((nota) => {
      if (!nota || typeof nota !== "object") return nota;
      const itens = (nota as Record<string, unknown>).itens;
      if (!Array.isArray(itens)) return nota;

      const { itens: transcritos, mudou } = transcreverItens(itens);
      if (!mudou) return nota;

      notasMudaram = true;
      return { ...(nota as Record<string, unknown>), itens: transcritos };
    });

    if (notasMudaram) {
      alteracoes.push({
        caminho: documento.ref.path,
        campo: "notasFiscais",
        antes: notas,
        depois: novasNotas,
      });
    }
  }
}

async function escreverBackup(alteracoes: AlteracaoDeNome[]): Promise<string> {
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivo = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(arquivo, JSON.stringify(alteracoes, null, 2), "utf8");
  return arquivo;
}

function imprimirExemplos(alteracoes: AlteracaoDeNome[]): void {
  for (const alteracao of alteracoes.slice(0, LIMITE_DE_EXEMPLOS)) {
    console.log(`  ${alteracao.caminho} [${alteracao.campo}]`);
    console.log(`    antes:  ${JSON.stringify(alteracao.antes)}`);
    console.log(`    depois: ${JSON.stringify(alteracao.depois)}`);
  }
  if (alteracoes.length > LIMITE_DE_EXEMPLOS) {
    console.log(`  ... e mais ${alteracoes.length - LIMITE_DE_EXEMPLOS} alteração(ões).`);
  }
}

async function aplicarAlteracoes(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  alteracoes: AlteracaoDeNome[],
): Promise<void> {
  for (const alteracao of alteracoes) {
    await db.doc(alteracao.caminho).update({ [alteracao.campo]: alteracao.depois });
  }
}

async function main(): Promise<void> {
  const salaEspecifica = lerSalaEspecifica();
  console.log(APLICAR ? "MODO APLICAÇÃO." : "MODO SIMULAÇÃO (nada é gravado). Use --apply para gravar.");

  const db = await carregarAdmin();
  const salas = salaEspecifica
    ? [await db.collection(COLECAO_SALAS).doc(salaEspecifica).get()]
    : (await db.collection(COLECAO_SALAS).get()).docs;

  const alteracoes: AlteracaoDeNome[] = [];

  for (const sala of salas) {
    if (!sala.exists) {
      console.log(`Sala ${sala.id} não encontrada.`);
      continue;
    }
    await planejarItensDaSala(db, sala.id, alteracoes);
    await planejarNotasDoHistorico(db, sala.id, alteracoes);
  }

  const arquivoDoBackup = await escreverBackup(alteracoes);
  console.log(`\n${alteracoes.length} campo(s) de nome a reprocessar.`);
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
  console.error("Falha ao reprocessar os nomes:", erro);
  process.exitCode = 1;
});
