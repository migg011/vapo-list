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

import { describe, it, beforeAll, afterAll } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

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
  // O emulator nao emite App Check, e a regra que exige ele e uma
  // PRE-EXISTENCIA (nao faz parte da janela de migracao). So ela fica
  // desligada no teste: as rules que vao para o deploy ficam intactas.
  return regras.replace(
    "return request.appcheck != null && request.appcheck.token.app_id != null;",
    "return true; // sem App Check no emulator",
  );
}

describe("rules da janela de migracao", () => {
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

  afterAll(async () => {
    await ambiente.cleanup();
  });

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
