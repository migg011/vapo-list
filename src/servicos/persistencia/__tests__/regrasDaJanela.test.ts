/**
 * As rules da janela de migração (fase 14).
 *
 * Este teste precisa do Firestore emulator: as rules são avaliadas por ele,
 * não pelo Vitest. Por isso ele fica FORA do include padrão do vitest
 * (vitest.config.ts) e roda com:
 *
 *   npx firebase-tools emulators:exec --only firestore --project demo-vapolist \
 *     "npx vitest run src/servicos/persistencia/__tests__/regrasDaJanela.test.ts"
 *
 * Ele prova o que a janela promete: as rules aceitam o schema novo E o
 * antigo, e continuam barrando o que precisam barrar.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp as TimestampDoServidor } from "firebase-admin/firestore";
import { processarTransferencia } from "../../../../api/_transferenciasDePerfil";

let ambiente: RulesTestEnvironment;
const HOST = "127.0.0.1";
const PORTA = 8080;
const ID_DA_SALA = "sala-de-teste";
const ID_DO_ITEM = "item-1";

const auth = { uid: "usuario-1" };

async function criarSala(): Promise<void> {
  await ambiente.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc(`salas/${ID_DA_SALA}`).set({
      idDoDono: "usuario-1",
      status: "ativa",
    });
    await db.doc(`salas/${ID_DA_SALA}/participantes/usuario-1`).set({
      uid: "usuario-1",
      nome: "Usuario",
      entrouEm: Date.now(),
    });
  });
}

async function regrasParaOEmulador(): Promise<string> {
  const regras = await readFile(join(process.cwd(), "firestore.rules"), "utf8");
  return regras;
}

beforeAll(async () => {
  ambiente = await initializeTestEnvironment({
    projectId: "demo-vapolist",
    firestore: {
      host: HOST,
      port: PORTA,
      rules: await regrasParaOEmulador(),
    },
  });
  await criarSala();
});

function reservarIdentidade(uid: string, nomeFixo: string): Promise<void> {
  const banco = ambiente.authenticatedContext(uid).firestore();
  const lote = writeBatch(banco);
  lote.set(doc(banco, "identidades", uid), { nomeFixo, apelido: "Apelido", apelidoAlteradoEm: serverTimestamp() });
  lote.set(doc(banco, "nomesFixos", nomeFixo), { uid });
  return lote.commit();
}

describe("identidade dos participantes", () => {
  it("reserva o mesmo @nome para apenas uma pessoa e deixa a outra tentar de novo", async () => {
    const pessoas = ["reserva-a", "reserva-b"];
    const resultados = await Promise.allSettled(pessoas.map((uid) => reservarIdentidade(uid, "mesmo_nome")));
    expect(resultados.map((resultado) => resultado.status).sort()).toEqual(["fulfilled", "rejected"]);
    const indice = resultados.findIndex((resultado) => resultado.status === "rejected");
    await assertSucceeds(reservarIdentidade(pessoas[indice], "outro_nome"));
  });

  it("impede nome fora do padrão, reserva isolada, troca de nome e exclusão pelo cliente", async () => {
    const uid = "nome-permanente";
    const banco = ambiente.authenticatedContext(uid).firestore();
    const perfil = doc(banco, "identidades", uid);
    await assertFails(reservarIdentidade(uid, "Maiusculo"));
    await assertFails(setDoc(doc(banco, "nomesFixos", "sem_perfil"), { uid }));
    await assertFails(setDoc(perfil, { nomeFixo: "sem_reserva", apelido: "Ana", apelidoAlteradoEm: serverTimestamp() }));
    await assertSucceeds(reservarIdentidade(uid, "permanente"));
    await assertFails(reservarIdentidade(uid, "outra_reserva"));
    await assertFails(updateDoc(perfil, { nomeFixo: "novo", apelidoAlteradoEm: serverTimestamp() }));
    await assertFails(deleteDoc(perfil));
    await assertFails(deleteDoc(doc(banco, "nomesFixos", "permanente")));
  });

  it("autoriza leitura pontual de exibição e impede listar perfis, ler reservas ou editar outro perfil", async () => {
    const uid = "perfil-visivel";
    await assertSucceeds(reservarIdentidade(uid, "visivel"));
    const banco = ambiente.authenticatedContext("outra-pessoa").firestore();
    await assertSucceeds(getDoc(doc(banco, "identidades", uid)));
    await assertFails(getDocs(collection(banco, "identidades")));
    await assertFails(getDoc(doc(banco, "nomesFixos", "visivel")));
    await assertFails(updateDoc(doc(banco, "identidades", uid), { apelido: "Outro", apelidoAlteradoEm: serverTimestamp() }));
    await assertFails(getDoc(doc(ambiente.unauthenticatedContext().firestore(), "identidades", uid)));
  });

  it("usa a hora do servidor, permite trocar após sete dias e reinicia o prazo", async () => {
    const uid = "prazo-apelido";
    await assertSucceeds(reservarIdentidade(uid, "prazo_apelido"));
    const banco = ambiente.authenticatedContext(uid).firestore();
    const perfil = doc(banco, "identidades", uid);
    await assertFails(updateDoc(perfil, { apelido: "Novo", apelidoAlteradoEm: serverTimestamp() }));
    await ambiente.withSecurityRulesDisabled(async (contexto) => {
      await updateDoc(doc(contexto.firestore(), "identidades", uid), {
        apelidoAlteradoEm: Timestamp.fromMillis(Date.now() - 7 * 24 * 60 * 60 * 1000 - 60_000),
      });
    });
    await assertFails(updateDoc(perfil, { apelido: "Novo", apelidoAlteradoEm: Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(perfil, { apelido: " <texto>", apelidoAlteradoEm: serverTimestamp() }));
    await assertFails(updateDoc(perfil, { apelido: "Apelido", apelidoAlteradoEm: serverTimestamp() }));
    await assertSucceeds(updateDoc(perfil, { apelido: "Novo", apelidoAlteradoEm: serverTimestamp() }));
    await assertFails(updateDoc(perfil, { apelido: "Outro", apelidoAlteradoEm: serverTimestamp() }));
  });
});

afterAll(async () => {
  await ambiente.cleanup();
});

async function prepararSalaParaGestao(sala: string, comVinculoDoDono = true): Promise<void> {
  await ambiente.withSecurityRulesDisabled(async (contexto) => {
    const banco = contexto.firestore();
    await setDoc(doc(banco, "salas", sala), { ownerId: "dono-gestao", ownerName: "Ana", status: "active" });
    if (comVinculoDoDono) await setDoc(doc(banco, "salas", sala, "participantes", "dono-gestao"), { nome: "Ana" });
    await setDoc(doc(banco, "salas", sala, "participantes", "membro-gestao"), { nome: "Bruno" });
  });
}

describe("transferência entre aparelhos", () => {
  let aplicativo: App;
  beforeAll(() => {
    aplicativo = initializeApp({ projectId: "demo-vapolist" }, "testes-transferencia");
  });
  afterAll(() => deleteApp(aplicativo));

  function contexto(uid: string, anonima = true): Parameters<typeof processarTransferencia>[0] {
    return { banco: getFirestore(aplicativo), pessoa: { uid, anonima }, emitirToken: async (origem) => `token-de-teste-${origem}` };
  }

  it("autoriza só o aparelho confirmado e entrega a sessão apenas uma vez sob concorrência", async () => {
    const origem = contexto("origem-transferencia");
    const destino = contexto("destino-transferencia");
    const outro = contexto("outro-transferencia");
    const criada = await processarTransferencia(origem, { acao: "criar" });
    const codigo = String(criada.codigo);
    const solicitada = await processarTransferencia(destino, { acao: "solicitar", codigo });
    const prova = String(solicitada.prova);
    await expect(processarTransferencia(outro, { acao: "solicitar", codigo })).rejects.toThrow("Já existe");
    await expect(processarTransferencia(destino, { acao: "consumir", codigo })).rejects.toThrow("Confirme");
    await expect(processarTransferencia(outro, { acao: "confirmar", codigo, prova })).rejects.toThrow("Código inválido");
    await processarTransferencia(origem, { acao: "confirmar", codigo, prova });
    await expect(processarTransferencia(destino, { acao: "solicitar", codigo })).resolves.toEqual({ aprovada: true });
    await expect(processarTransferencia(outro, { acao: "consumir", codigo })).rejects.toThrow("outro aparelho");
    const usos = await Promise.allSettled([
      processarTransferencia(destino, { acao: "consumir", codigo }),
      processarTransferencia(destino, { acao: "consumir", codigo }),
    ]);
    expect(usos.filter((uso) => uso.status === "fulfilled")).toEqual([
      { status: "fulfilled", value: { token: "token-de-teste-origem-transferencia" } },
    ]);
    await expect(processarTransferencia(destino, { acao: "consumir", codigo })).rejects.toThrow("Código inválido");
  });

  it("recusa códigos vencidos ou substituídos e preserva o perfil que já tem dados", async () => {
    const origem = contexto("origem-expirada");
    const destino = contexto("destino-com-perfil");
    const primeiro = await processarTransferencia(origem, { acao: "criar" });
    const segundo = await processarTransferencia(origem, { acao: "criar" });
    const codigo = String(segundo.codigo);
    await expect(processarTransferencia(destino, { acao: "solicitar", codigo: String(primeiro.codigo) })).rejects.toThrow("Código inválido");
    await origem.banco.doc("identidades/destino-com-perfil").set({ apelido: "Já registrado" });
    await expect(processarTransferencia(destino, { acao: "solicitar", codigo })).rejects.toThrow("já tem um perfil");
    await origem.banco.doc("transferenciasDePerfil/origem-expirada").update({ expiraEm: TimestampDoServidor.fromMillis(0) });
    await expect(processarTransferencia(contexto("destino-vazio"), { acao: "solicitar", codigo })).rejects.toThrow("Código inválido");
  });

  it("impede ler ou alterar registros de transferência pelo Firestore do cliente", async () => {
    const banco = ambiente.authenticatedContext("origem-transferencia").firestore();
    const registro = doc(banco, "transferenciasDePerfil", "origem-transferencia");
    await assertFails(getDoc(registro));
    await assertFails(setDoc(registro, { aprovada: true }));
  });
});

it("limita os sinais de presença ao próprio perfil, à sala compartilhada e à validade curta", async () => {
  const sala = "PRESENCA-A";
  await prepararSalaParaGestao(sala);
  const membro = ambiente.authenticatedContext("membro-gestao").firestore();
  const dono = ambiente.authenticatedContext("dono-gestao").firestore();
  const estranho = ambiente.authenticatedContext("estranho-presenca").firestore();
  const sinal = doc(membro, "salas", sala, "presencas", "aba-1");
  const dados = () => ({
    uid: "membro-gestao",
    atualizadoEm: serverTimestamp(),
    validoAte: Timestamp.fromMillis(Date.now() + 12_000),
  });
  await assertFails(setDoc(sinal, { ...dados(), uid: "dono-gestao" }));
  await assertFails(setDoc(sinal, { ...dados(), validoAte: Timestamp.fromMillis(Date.now() - 1000) }));
  await assertFails(setDoc(sinal, { ...dados(), validoAte: Timestamp.fromMillis(Date.now() + 60_000) }));
  await assertFails(setDoc(sinal, { ...dados(), atualizadoEm: Timestamp.fromMillis(0) }));
  await assertSucceeds(setDoc(sinal, dados()));
  await assertFails(setDoc(doc(dono, "salas", sala, "presencas", "aba-1"), { ...dados(), uid: "dono-gestao" }));
  await assertSucceeds(getDocs(collection(dono, "salas", sala, "presencas")));
  await assertFails(getDocs(collection(estranho, "salas", sala, "presencas")));
  await assertFails(setDoc(doc(estranho, "salas", sala, "presencas", "outra-aba"), { ...dados(), uid: "estranho-presenca" }));
  await assertSucceeds(deleteDoc(sinal));
});

describe("gestão de papéis e acesso da sala", () => {
  it("impede trocar o dono mesmo em lote com vínculo para o dono atual", async () => {
    const sala = "GESTAO-A";
    await prepararSalaParaGestao(sala, false);
    const dono = ambiente.authenticatedContext("dono-gestao").firestore();
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const salaDoDono = doc(dono, "salas", sala);
    const destino = { idDoDono: "membro-gestao", nomeDoDono: "Bruno" };
    await assertFails(updateDoc(doc(membro, "salas", sala), destino));
    await assertFails(updateDoc(salaDoDono, { idDoDono: "estranho", nomeDoDono: "Outra pessoa" }));
    await assertFails(updateDoc(salaDoDono, destino));
    const lote = writeBatch(dono);
    lote.set(doc(dono, "salas", sala, "participantes", "dono-gestao"), { nome: "Ana" });
    lote.update(salaDoDono, destino);
    await assertFails(lote.commit());
    await assertSucceeds(getDoc(salaDoDono));
    await assertFails(deleteDoc(doc(membro, "salas", sala)));
    expect((await getDoc(salaDoDono)).data()?.ownerId).toBe("dono-gestao");
  });

  it("impede reentrada e leitura do histórico até o dono liberar o acesso", async () => {
    const sala = "GESTAO-B";
    await prepararSalaParaGestao(sala);
    const dono = ambiente.authenticatedContext("dono-gestao").firestore();
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const bloqueio = doc(dono, "salas", sala, "bloqueios", "membro-gestao");
    const vinculo = doc(membro, "salas", sala, "participantes", "membro-gestao");
    const mes = doc(membro, "salas", sala, "historico", "2026-11");
    await assertSucceeds(setDoc(mes, { gastoTotal: 5 }));
    await assertFails(deleteDoc(mes));
    await assertFails(getDocs(collection(membro, "salas", sala, "bloqueios")));
    await assertFails(deleteDoc(doc(dono, "salas", sala, "participantes", "membro-gestao")));
    const lote = writeBatch(dono);
    lote.set(bloqueio, { nome: "Bruno", bloqueadoEm: serverTimestamp() });
    lote.delete(doc(dono, "salas", sala, "participantes", "membro-gestao"));
    await assertSucceeds(lote.commit());
    await assertFails(getDoc(mes));
    await assertFails(setDoc(vinculo, { nome: "Bruno" }));
    await assertFails(deleteDoc(doc(membro, "salas", sala, "bloqueios", "membro-gestao")));
    await assertSucceeds(deleteDoc(bloqueio));
    await assertSucceeds(setDoc(vinculo, { nome: "Bruno" }));
    await assertSucceeds(getDoc(mes));
  });

  it("não deixa remover e transferir a propriedade ao mesmo membro em operações concorrentes", async () => {
    const sala = "GESTAO-C";
    await prepararSalaParaGestao(sala);
    const dono = ambiente.authenticatedContext("dono-gestao").firestore();
    const remocao = writeBatch(dono);
    remocao.set(doc(dono, "salas", sala, "bloqueios", "membro-gestao"), { nome: "Bruno", bloqueadoEm: serverTimestamp() });
    remocao.delete(doc(dono, "salas", sala, "participantes", "membro-gestao"));
    const resultados = await Promise.allSettled([
      remocao.commit(),
      updateDoc(doc(dono, "salas", sala), { idDoDono: "membro-gestao", nomeDoDono: "Bruno" }),
    ]);
    expect(resultados.map((resultado) => resultado.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("rules da janela de migracao", () => {
  it("aceita o item no schema novo", async () => {
    await ambiente.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`salas/${ID_DA_SALA}/itens/${ID_DO_ITEM}`).delete();
    });

    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertSucceeds(
      db.doc(`salas/${ID_DA_SALA}/itens/${ID_DO_ITEM}`).set({
        nome: "Leite",
        quantidade: 2,
        status: "pendente",
        preco: 5.5,
        precoTotal: 11,
        idDaCategoria: "laticinios",
      }),
    );
  });

  it("aceita o item no schema antigo", async () => {
    await ambiente.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`salas/${ID_DA_SALA}/itens/item-antigo`).delete();
    });

    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertSucceeds(
      db.doc(`salas/${ID_DA_SALA}/itens/item-antigo`).set({
        name: "Leite",
        qty: 2,
        status: "pending",
        price: 5.5,
        totalPrice: 11,
        categoryId: "laticinios",
      }),
    );
  });

  it("recusa o item de quem nao e da sala", async () => {
    const db = ambiente.authenticatedContext("estranho").firestore();
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-indevido`).set({
        nome: "Leite",
        quantidade: 1,
        status: "pendente",
      }),
    );
  });

  it("recusa o nome vazio ou com HTML", async () => {
    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-invalido`).set({
        nome: "",
        quantidade: 1,
        status: "pendente",
      }),
    );
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-invalido-2`).set({
        nome: "<script>alert(1)</script>",
        quantidade: 1,
        status: "pendente",
      }),
    );
  });

  it("recusa a quantidade invalida", async () => {
    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-sem-quantidade`).set({
        nome: "Leite",
        quantidade: 0,
        status: "pendente",
      }),
    );
  });

  it("aceita a quantidade fracionária do kg (P2, §11)", async () => {
    await ambiente.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`salas/${ID_DA_SALA}/itens/item-kg`).delete();
    });

    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertSucceeds(
      db.doc(`salas/${ID_DA_SALA}/itens/item-kg`).set({
        nome: "Melancia",
        quantidade: 0.97,
        status: "pendente",
        preco: 12.5,
        precoTotal: 12.13,
      }),
    );
  });

  it("recusa a quantidade negativa", async () => {
    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-quantidade-negativa`).set({
        nome: "Leite",
        quantidade: -1,
        status: "pendente",
      }),
    );
  });

  it("recusa o precoTotal incoerente com o preco e a quantidade", async () => {
    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-incoerente`).set({
        nome: "Leite",
        quantidade: 2,
        preco: 5.5,
        precoTotal: 99,
        status: "pendente",
      }),
    );
  });

  it("recusa o status fora dos dois conjuntos", async () => {
    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertFails(
      db.doc(`salas/${ID_DA_SALA}/itens/item-status-errado`).set({
        nome: "Leite",
        quantidade: 1,
        status: "qualquer-coisa",
      }),
    );
  });

  it("aceita a leitura da sala por quem participa", async () => {
    const db = ambiente.authenticatedContext(auth.uid).firestore();
    await assertSucceeds(db.doc(`salas/${ID_DA_SALA}`).get());
  });

  it("recusa a leitura da sala por quem nao participa", async () => {
    const db = ambiente.authenticatedContext("estranho").firestore();
    await assertFails(db.doc(`salas/${ID_DA_SALA}`).get());
  });
});

/* ────────────────────────── Apelidos de produto ────────────────────────── */

describe("apelidos de produto por sala", () => {
  const SALA = "SALA-APELIDOS";

  beforeAll(async () => {
    await prepararSalaParaGestao(SALA);
  });

  function documentoDoApelido(
    campos: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      chaveFiscal: "biscoito-choc-180g",
      rotuloFiscal: "BISC CHOC 180G",
      nomePlanejado: "biscoito",
      confirmadoEm: serverTimestamp(),
      origem: "manual",
      ...campos,
    };
  }

  it("aceita o apelido gravado e lido por quem participa da sala", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const caminho = doc(membro, "salas", SALA, "apelidos", "biscoito-choc-180g");
    await assertSucceeds(setDoc(caminho, documentoDoApelido()));

    const dono = ambiente.authenticatedContext("dono-gestao").firestore();
    await assertSucceeds(getDoc(doc(dono, "salas", SALA, "apelidos", "biscoito-choc-180g")));
  });

  it("recusa gravar ou ler o apelido de fora da sala", async () => {
    const estranho = ambiente.authenticatedContext("estranho-apelido").firestore();
    await assertFails(setDoc(
      doc(estranho, "salas", SALA, "apelidos", "outro-produto"),
      documentoDoApelido(),
    ));
    await assertFails(getDoc(
      doc(estranho, "salas", SALA, "apelidos", "biscoito-choc-180g"),
    ));
  });

  it("recusa apelido com HTML, origem automatica, campo extra ou hora do cliente", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const caminho = (chave: string) => doc(membro, "salas", SALA, "apelidos", chave);

    await assertFails(setDoc(caminho("html"), documentoDoApelido({ rotuloFiscal: "<b>BISC CHOC</b>" })));
    await assertFails(setDoc(caminho("auto"), documentoDoApelido({ origem: "automatico" })));
    await assertFails(setDoc(caminho("extra"), documentoDoApelido({ extra: true })));
    await assertFails(setDoc(caminho("instante"), documentoDoApelido({ confirmadoEm: Timestamp.fromMillis(0) })));
  });

  it("qualquer membro esquece um aprendizado; quem está fora da sala não", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const caminhoDoMembro = doc(membro, "salas", SALA, "apelidos", "par-a-esquecer");
    await assertSucceeds(setDoc(caminhoDoMembro, documentoDoApelido({ chaveFiscal: "par-a-esquecer" })));
    await assertSucceeds(deleteDoc(caminhoDoMembro));

    const dono = ambiente.authenticatedContext("dono-gestao").firestore();
    const caminhoDoDono = doc(dono, "salas", SALA, "apelidos", "par-do-dono");
    await assertSucceeds(setDoc(caminhoDoDono, documentoDoApelido({ chaveFiscal: "par-do-dono" })));

    const estranho = ambiente.authenticatedContext("estranho-apelido").firestore();
    await assertFails(deleteDoc(doc(estranho, "salas", SALA, "apelidos", "par-do-dono")));
  });
});

/* ─────────────────── Histórico de QRs sincronizado ─────────────────── */

describe("historico de QRs por sala", () => {
  const SALA_QR = "SALA-QR";
  const CHAVE_VALIDA = "1".repeat(44);

  beforeAll(async () => {
    await prepararSalaParaGestao(SALA_QR);
  });

  function documentoDoQr(
    chaveDeAcesso: string = CHAVE_VALIDA,
    campos: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      chaveDeAcesso,
      url: `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${chaveDeAcesso}`,
      estado: "AM",
      nomeEstado: "Amazonas",
      lidoEm: 1796776161655,
      origem: "camera",
      ...campos,
    };
  }

  it("membro grava e lê o espelho; outro membro lê; estranho não", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const caminho = doc(membro, "salas", SALA_QR, "historicoDeQr", CHAVE_VALIDA);
    await assertSucceeds(setDoc(caminho, documentoDoQr()));

    const dono = ambiente.authenticatedContext("dono-gestao").firestore();
    await assertSucceeds(getDoc(doc(dono, "salas", SALA_QR, "historicoDeQr", CHAVE_VALIDA)));

    const estranho = ambiente.authenticatedContext("estranho-qr").firestore();
    await assertFails(getDoc(doc(estranho, "salas", SALA_QR, "historicoDeQr", CHAVE_VALIDA)));
    await assertFails(setDoc(
      doc(estranho, "salas", SALA_QR, "historicoDeQr", "2".repeat(44)),
      documentoDoQr("2".repeat(44)),
    ));
  });

  it("recusa chave divergente do documento, origem inválida, campo extra e URL com HTML", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const caminho = (chave: string) => doc(membro, "salas", SALA_QR, "historicoDeQr", chave);

    await assertFails(setDoc(caminho("3".repeat(44)), documentoDoQr(CHAVE_VALIDA)));
    await assertFails(setDoc(caminho("4".repeat(44)), documentoDoQr("4".repeat(44), { origem: "desconhecida" })));
    await assertFails(setDoc(caminho("5".repeat(44)), documentoDoQr("5".repeat(44), { extra: true })));
    await assertFails(setDoc(caminho("6".repeat(44)), documentoDoQr("6".repeat(44), { url: "https://x/<script>" })));
    await assertFails(setDoc(caminho("curta"), documentoDoQr("curta")));
  });

  it("membro remove o espelho da sala", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    const caminho = doc(membro, "salas", SALA_QR, "historicoDeQr", CHAVE_VALIDA);
    await assertSucceeds(deleteDoc(caminho));
  });
});

/* ─────────────── Janela de coleções fechada (Sprint 18) ─────────────── */

describe("coleções antigas da janela de migração", () => {
  const SALA_FECHADA = "SALA-JANELA-FECHADA";

  beforeAll(async () => {
    await prepararSalaParaGestao(SALA_FECHADA);
  });

  it("membro não escreve mais na coleção items antiga", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    await assertFails(setDoc(
      doc(membro, "salas", SALA_FECHADA, "items", "item-legado"),
      { nome: "Leite", quantidade: 1, status: "pendente" },
    ));
    await assertFails(deleteDoc(doc(membro, "salas", SALA_FECHADA, "items", "item-legado")));
  });

  it("autenticado não lê nem escreve nas coleções raiz antigas", async () => {
    const banco = ambiente.authenticatedContext("membro-gestao").firestore();
    await assertFails(setDoc(doc(banco, "product_mappings", "ARROZ"), { displayName: "Arroz" }));
    await assertFails(setDoc(doc(banco, "semanticDictionary", "v1__x__arroz__x__x"), { canonicalName: "arroz" }));
    await assertFails(getDoc(doc(banco, "product_mappings", "ARROZ")));
    await assertFails(getDoc(doc(banco, "semanticDictionary", "v1__x__arroz__x__x")));
  });

  it("coleções novas seguem aceitas para membro", async () => {
    const membro = ambiente.authenticatedContext("membro-gestao").firestore();
    await assertSucceeds(setDoc(
      doc(membro, "salas", SALA_FECHADA, "itens", "item-novo"),
      { nome: "Leite", quantidade: 1, status: "pendente" },
    ));
    await assertSucceeds(setDoc(doc(membro, "mapeamentosProduto", "ARROZ"), { displayName: "Arroz" }));
    await assertSucceeds(setDoc(doc(membro, "dicionarioSemantico", "v1__x__arroz__x__x"), { canonicalName: "arroz" }));
  });
});

/* ────────────────────────── Perfil privado ────────────────────────── */

function entradaDoIndice(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    rotulo: "mercado",
    papel: "dono",
    criadaEm: 100,
    atualizadaEm: 100,
    ...overrides,
  };
}

describe("indice privado de salas do perfil", () => {
  const dono = auth.uid;

  it("o dono cria, le e lista a propria entrada", async () => {
    const db = ambiente.authenticatedContext(dono).firestore();

    await assertSucceeds(
      setDoc(
        doc(db, "perfis", dono, "salas", "AAAA-AAAA"),
        entradaDoIndice(),
      ),
    );
    await assertSucceeds(getDoc(doc(db, "perfis", dono, "salas", "AAAA-AAAA")));

    const lista = await getDocs(collection(db, "perfis", dono, "salas"));
    expect(lista.size).toBeGreaterThan(0);
  });

  it("o dono atualiza o rotulo (renomeio offline sobe no replay)", async () => {
    const db = ambiente.authenticatedContext(dono).firestore();

    await assertSucceeds(
      setDoc(doc(db, "perfis", dono, "salas", "AAAA-AAAA"), {
        rotulo: "mercado da semana",
        papel: "dono",
        criadaEm: 100,
        atualizadaEm: 200,
      }),
    );

    const instantaneo = await getDoc(
      doc(db, "perfis", dono, "salas", "AAAA-AAAA"),
    );
    expect(instantaneo.data()?.rotulo).toBe("mercado da semana");
  });

  it("outro usuario nao le nem lista o indice alheio", async () => {
    const db = ambiente.authenticatedContext("estranho").firestore();

    await assertFails(getDoc(doc(db, "perfis", dono, "salas", "AAAA-AAAA")));
    await assertFails(getDocs(collection(db, "perfis", dono, "salas")));
  });

  it("nem quem participa da sala le o indice privado do dono", async () => {
    await ambiente.withSecurityRulesDisabled(async (ctx) => {
      await ctx
        .firestore()
        .doc(`salas/${ID_DA_SALA}/participantes/participante-1`)
        .set({ uid: "participante-1", nome: "Participante", entrouEm: 1 });
    });

    const db = ambiente.authenticatedContext("participante-1").firestore();

    // A sala ele acessa (é membro); o perfil do dono, nunca.
    await assertSucceeds(db.doc(`salas/${ID_DA_SALA}`).get());
    await assertFails(getDoc(doc(db, "perfis", dono, "salas", "AAAA-AAAA")));
  });

  it("recusa rotulo vazio, com HTML ou acima de 40 caracteres", async () => {
    const db = ambiente.authenticatedContext(dono).firestore();

    await assertFails(
      setDoc(
        doc(db, "perfis", dono, "salas", "ROTULO-VAZIO"),
        entradaDoIndice({ rotulo: "" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db, "perfis", dono, "salas", "ROTULO-HTML"),
        entradaDoIndice({ rotulo: "<b>mercado</b>" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db, "perfis", dono, "salas", "ROTULO-LONGO"),
        entradaDoIndice({ rotulo: "a".repeat(41) }),
      ),
    );
  });

  it("recusa papel fora do contrato e versao nao numerica", async () => {
    const db = ambiente.authenticatedContext(dono).firestore();

    await assertFails(
      setDoc(
        doc(db, "perfis", dono, "salas", "PAPEL-ERRADO"),
        entradaDoIndice({ papel: "chefe" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db, "perfis", dono, "salas", "VERSAO-ERRADA"),
        entradaDoIndice({ criadaEm: "ontem" }),
      ),
    );
  });

  it("o dono apaga a propria entrada; outro usuario nao", async () => {
    const donoDb = ambiente.authenticatedContext(dono).firestore();
    const estranhoDb = ambiente.authenticatedContext("estranho").firestore();

    await ambiente.withSecurityRulesDisabled(async (ctx) => {
      await ctx
        .firestore()
        .doc(`perfis/${dono}/salas/BBBB-BBBB`)
        .set(entradaDoIndice());
    });

    await assertFails(
      deleteDoc(doc(estranhoDb, "perfis", dono, "salas", "BBBB-BBBB")),
    );
    await assertSucceeds(
      deleteDoc(doc(donoDb, "perfis", dono, "salas", "BBBB-BBBB")),
    );
  });
});


async function createMemberRoom(): Promise<void> {
  await ambiente.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc('salas/RULE-ROOM').set({ idDoDono: 'owner', status: 'ativa' });
    await context.firestore().doc('salas/RULE-ROOM/participantes/member').set({ uid: 'member', nome: 'Participante', entrouEm: 1 });
  });
}

describe('Campos protegidos da sala', () => {
  it('impede trocar o proprietário junto de um campo permitido', async () => {
    await createMemberRoom();
    const database = ambiente.authenticatedContext('member').firestore();
    await assertFails(database.doc('salas/RULE-ROOM').set({ idDoDono: 'member', ultimaAtividade: 2 }, { merge: true }));
    await assertFails(database.doc('salas/RULE-ROOM').set({ ownerId: 'member', ultimaAtividade: 2 }, { merge: true }));
  });

  it('permite salvar as preferências de categoria isoladamente', async () => {
    await createMemberRoom();
    const database = ambiente.authenticatedContext('member').firestore();
    await assertSucceeds(database.doc('salas/RULE-ROOM').set({ categorizationPreferences: { arroz: { categoryId: 'mercearia', count: 1, lastUsed: 2 } } }, { merge: true }));
  });

  it('recusa preferências com tipo inválido mesmo acompanhadas de atividade', async () => {
    await createMemberRoom();
    const database = ambiente.authenticatedContext('member').firestore();
    await assertFails(database.doc('salas/RULE-ROOM').set({ categorizationPreferences: 'invalid', ultimaAtividade: 2 }, { merge: true }));
  });

  it('reserva o encerramento da sala ao proprietário', async () => {
    await createMemberRoom();
    const memberDatabase = ambiente.authenticatedContext('member').firestore();
    const ownerDatabase = ambiente.authenticatedContext('owner').firestore();
    await assertFails(memberDatabase.doc('salas/RULE-ROOM').set({ status: 'excluida' }, { merge: true }));
    await assertSucceeds(ownerDatabase.doc('salas/RULE-ROOM').set({ status: 'excluida' }, { merge: true }));
  });

  it('aceita a criação de sala com o contrato antigo do proprietário', async () => {
    const database = ambiente.authenticatedContext('owner').firestore();
    await assertSucceeds(database.doc('salas/LEGACY-ROOM').set({ ownerId: 'owner', status: 'active' }));
  });
});


it('um vínculo antigo não permite ler nem recriar itens de sala já excluída', async () => {
  await ambiente.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc('salas/DELETED-ROOM').delete();
    await context.firestore().doc('salas/DELETED-ROOM/participantes/stale-member').set({ uid: 'stale-member', nome: 'Antigo', entrouEm: 1 });
    await context.firestore().doc('salas/DELETED-ROOM/items/old-item').set({ name: 'Arroz', qty: 1, status: 'pending' });
  });
  const database = ambiente.authenticatedContext('stale-member').firestore();
  await assertFails(database.doc('salas/DELETED-ROOM/items/old-item').get());
  await assertFails(database.doc('salas/DELETED-ROOM/items/new-item').set({ name: 'Arroz', qty: 1, status: 'pending' }));
});
