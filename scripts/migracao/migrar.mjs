/**
 * Script de migração do schema persistido (fase 14).
 *
 * Renomeia os campos dos documentos para o schema em português. O app já
 * grava o schema novo e lê os dois, então a migração pode rodar a qualquer
 * momento — e pode rodar de novo (é idempotente).
 *
 * USO (pelo usuário, com as credenciais do Admin SDK):
 *
 *   node scripts/migracao/migrar.mjs              # simula: mostra o que faria
 *   node scripts/migracao/migrar.mjs --apply      # aplica de verdade
 *   node scripts/migracao/migrar.mjs --backup     # só exporta o backup
 *
 * As credenciais vêm do ambiente:
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json
 * ou da credencial padrão do gcloud (`gcloud auth application-default login`).
 *
 * O script é uma das poucas coisas do projeto que NÃO roda no navegador: ele
 * usa o Admin SDK, que ignora as rules — por isso o backup é obrigatório e o
 * modo padrão é a simulação.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CAMPOS_DA_SALA,
  CAMPOS_DO_DICIONARIO,
  CAMPOS_DO_HISTORICO,
  CAMPOS_DO_ITEM,
  CAMPOS_DO_ITEM_HISTORICO,
  CAMPOS_DO_MAPEAMENTO,
  CAMPOS_DO_PARTICIPANTE,
  CAMPOS_DO_TOTAL_DE_CATEGORIA,
  COLECAO_DE_DICIONARIO,
  COLECAO_DE_ITENS,
  COLECAO_DE_MAPEAMENTOS,
  SUBDOCUMENTOS,
  VALOR_DA_ORIGEM,
  VALOR_DO_STATUS,
  VALOR_DO_STATUS_DA_SALA,
} from "../../src/servicos/persistencia/esquema.ts";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SIMULAR = !process.argv.includes("--apply");
const SO_BACKUP = process.argv.includes("--backup");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "migracao");

const COLECAO_SALAS = "salas";

/* ---------- a tradução (o mesmo schema que o app usa) ---------- */

function renomear(dados, mapa) {
  const traduzido = {};
  let mudou = false;

  for (const [chave, valor] of Object.entries(dados)) {
    const novoNome = mapa[chave];
    if (novoNome && novoNome !== chave) {
      // O campo novo já existe (o app gravou depois da 1ª passada): o valor
      // novo é o ATUAL e o antigo está obsoleto — nunca sobrescreve, senão
      // rodar o script de novo ressuscitaria o valor antigo por cima do novo
      // (o leitor do app prioriza o nome novo, e a migração segue a mesma
      // arbitragem).
      if (novoNome in dados) {
        mudou = true;
        continue;
      }
      traduzido[novoNome] = valor;
      mudou = true;
    } else {
      traduzido[chave] = valor;
    }
  }
  return { dados: traduzido, mudou };
}

function traduzirValores(dados, mapa) {
  let mudou = false;
  const traduzido = { ...dados };

  if ("status" in mapa && typeof traduzido.status === "string") {
    const novo = VALOR_DO_STATUS[traduzido.status] ?? traduzido.status;
    if (novo !== traduzido.status) {
      traduzido.status = novo;
      mudou = true;
    }
  }
  if ("source" in mapa && typeof traduzido.source === "string") {
    const novo = VALOR_DA_ORIGEM[traduzido.source] ?? traduzido.source;
    if (novo !== traduzido.source) {
      traduzido.source = novo;
      mudou = true;
    }
  }
  if ("status" in mapa && mapa === CAMPOS_DA_SALA && typeof traduzido.status === "string") {
    const novo = VALOR_DO_STATUS_DA_SALA[traduzido.status] ?? traduzido.status;
    if (novo !== traduzido.status) {
      traduzido.status = novo;
      mudou = true;
    }
  }
  return { dados: traduzido, mudou };
}

function migrarDocumento(dados, mapa) {
  const renomeado = renomear(dados, mapa);
  const comValores = traduzirValores(renomeado.dados, mapa);
  return { dados: comValores.dados, mudou: renomeado.mudou || comValores.mudou };
}

/* ---------- o script ---------- */

async function carregarAdmin() {
  const { initializeApp, applicationDefault, getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  if (getApps().length === 0) {
    initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
  }
  return getFirestore();
}

function resumo(dados) {
  return Object.fromEntries(
    Object.entries(dados).map(([chave, valor]) => [
      chave,
      valor instanceof Date ? valor.toISOString() : valor,
    ]),
  );
}

async function main() {
  console.log(SIMULAR ? "MODO SIMULAÇÃO (nada é gravado). Use --apply para gravar." : "MODO APLICAÇÃO.");
  const db = await carregarAdmin();

  const plano = [];
  const registrar = (caminho, dados) => plano.push({ caminho, dados });
  const colecao = (...segmentos) => db.collection(...segmentos);
  const ler = async (...segmentos) => {
    const instantaneo = await colecao(...segmentos).get();
    return instantaneo.docs;
  };

  // --- salas ---
  const salas = await ler(COLECAO_SALAS);
  for (const sala of salas) {
    const migrado = migrarDocumento(sala.data() ?? {}, CAMPOS_DA_SALA);
    if (migrado.mudou) registrar(sala.ref.path, migrado.dados);

    // --- itens ---
    const itens = await ler(COLECAO_SALAS, sala.id, COLECAO_DE_ITENS.antigo);
    for (const item of itens) {
      const m = migrarDocumento(item.data() ?? {}, CAMPOS_DO_ITEM);
      if (m.mudou) registrar(item.ref.path, m.dados);
    }

    // --- participantes ---
    const participantes = await ler(COLECAO_SALAS, sala.id, "participantes");
    for (const p of participantes) {
      const m = migrarDocumento(p.data() ?? {}, CAMPOS_DO_PARTICIPANTE);
      if (m.mudou) registrar(p.ref.path, m.dados);
    }

    // --- histórico ---
    const historicos = await ler(COLECAO_SALAS, sala.id, "historico");
    for (const h of historicos) {
      const dados = h.data() ?? {};

      // As estruturas aninhadas PRIMEIRO: o campo vive no nome novo (o app
      // já grava nesse nome desde a fase 14) OU no antigo (o app de antes da
      // fase 14). Traduzo as duas formas — cada uma é idempotente: não
      // renomeia o que já está em português.
      for (const sub of SUBDOCUMENTOS.historico ?? []) {
        const nomeNovo = CAMPOS_DO_HISTORICO[sub.chave] ?? sub.chave;
        for (const nome of [nomeNovo, sub.chave]) {
          const valor = dados[nome];
          if (valor === undefined || valor === null) continue;
          if (sub.porChave && typeof valor === "object") {
            dados[nome] = Object.fromEntries(
              Object.entries(valor).map(([id, entrada]) => {
                const m = migrarDocumento(entrada, sub.mapa);
                return [id, m.dados];
              }),
            );
          } else if (Array.isArray(valor)) {
            dados[nome] = valor.map((entrada) => migrarDocumento(entrada, sub.mapa).dados);
          }
        }
      }

      const renomeado = renomear(dados, CAMPOS_DO_HISTORICO);
      let mudou = renomeado.mudou;

      const comValores = traduzirValores(renomeado.dados, CAMPOS_DO_HISTORICO);
      if (comValores.mudou) mudou = true;
      if (mudou) registrar(h.ref.path, comValores.dados);
    }
  }

  // --- coleções da raiz ---
  const mapeamentos = await ler(COLECAO_DE_MAPEAMENTOS.antigo);
  for (const m of mapeamentos) {
    const migrado = migrarDocumento(m.data() ?? {}, CAMPOS_DO_MAPEAMENTO);
    if (migrado.mudou) registrar(m.ref.path, migrado.dados);
  }

  const dicionario = await ler(COLECAO_DE_DICIONARIO.antigo);
  for (const d of dicionario) {
    const migrado = migrarDocumento(d.data() ?? {}, CAMPOS_DO_DICIONARIO);
    if (migrado.mudou) registrar(d.ref.path, migrado.dados);
  }

  console.log(`\n${plano.length} documento(s) a migrar.`);

  // --- backup ---
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivoDoBackup = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(
    arquivoDoBackup,
    JSON.stringify(plano.map((p) => ({ caminho: p.caminho, dados: resumo(p.dados) })), null, 2),
    "utf8",
  );
  console.log(`Backup escrito em: ${arquivoDoBackup}`);

  if (SO_BACKUP) {
    console.log("Só o backup foi pedido. Nada foi gravado.");
    return;
  }

  if (SIMULAR) {
    console.log("\nSimulação: os 5 primeiros documentos seriam:");
    for (const p of plano.slice(0, 5)) {
      console.log(`  ${p.caminho} -> ${Object.keys(p.dados).join(", ")}`);
    }
    console.log("\nRode com --apply para gravar.");
    return;
  }

  for (const p of plano) {
    const partes = p.caminho.split("/");
    await db.doc(...partes).set(p.dados, { merge: true });
  }
  console.log(`\n${plano.length} documento(s) migrado(s).`);
}

main().catch((erro) => {
  console.error("Falha na migração:", erro);
  process.exitCode = 1;
});
