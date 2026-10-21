import { describe, it, expect, beforeEach } from "vitest";

interface QueuedWrite {
  path: string;
  authorityVersion: number;
  data: string;
}

interface TabState {
  tabId: string;
  queuedWrites: QueuedWrite[];
  lastKnownServerAv: number;
}

interface ServerState {
  documents: Map<string, { authorityVersion: number; data: string; committedBy: string }>;
}

function createServer(): ServerState {
  return { documents: new Map() };
}

function createTab(tabId: string): TabState {
  return { tabId, queuedWrites: [], lastKnownServerAv: 0 };
}

function commitWrite(
  server: ServerState,
  tab: TabState,
  path: string,
  data: string,
): void {
  const existing = server.documents.get(path);
  const nextAv = (existing?.authorityVersion ?? 0) + 1;
  server.documents.set(path, { authorityVersion: nextAv, data, committedBy: tab.tabId });
  tab.lastKnownServerAv = nextAv;
}

function enfileirarEscrita(tab: TabState, path: string, data: string): void {
  // createCausalPatch faz authorityVersion = expectedBaseVersion + 1
  tab.queuedWrites.push({ path, authorityVersion: tab.lastKnownServerAv + 1, data });
}

function replayTab(
  tab: TabState,
  server: ServerState,
): Array<{ path: string; action: string; reason: string }> {
  const results: Array<{ path: string; action: string; reason: string }> = [];

  for (const write of tab.queuedWrites) {
    const serverDoc = server.documents.get(write.path);

    // Mesma ordem de verificações que detectarEReconciliar
    if (!serverDoc) {
      const nextAv = 1;
      server.documents.set(write.path, {
        authorityVersion: nextAv,
        data: write.data,
        committedBy: tab.tabId,
      });
      tab.lastKnownServerAv = nextAv;
      results.push({ path: write.path, action: "commit", reason: "documento_criado_enquanto_offline" });
      continue;
    }

    const serverAv = serverDoc.authorityVersion;

    if (write.authorityVersion <= serverAv) {
      results.push({
        path: write.path,
        action: "skip",
        reason: `versaoDeAutoridadeDesatualizada:enfileirada=${write.authorityVersion}<=servidor=${serverAv}`,
      });
      continue;
    }

    const nextAv = serverAv + 1;
    server.documents.set(write.path, {
      authorityVersion: nextAv,
      data: write.data,
      committedBy: tab.tabId,
    });
    tab.lastKnownServerAv = nextAv;
    results.push({ path: write.path, action: "commit", reason: `av=${nextAv}` });
  }

  tab.queuedWrites = [];
  return results;
}

describe("integração entre abas — difusão + versão de autoridade", () => {
  let server: ServerState;
  let tabA: TabState;
  let tabB: TabState;

  beforeEach(() => {
    server = createServer();
    tabA = createTab("tab-a");
    tabB = createTab("tab-b");
  });

  it("1: tabA confirma, tabB tem escrita obsoleta no mesmo doc — pula no replay", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "item-A-v1");

    enfileirarEscrita(tabB, "salas/list/items/item-1", "item-B-stale");
    const results = replayTab(tabB, server);

    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("skip");
    expect(results[0].reason).toContain("versaoDeAutoridadeDesatualizada");
    expect(results[0].reason).toContain("enfileirada=1<=servidor=1");
  });

  it("2: tabB enfileira (doc existe), tabA commita, tabB skipa stale", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "base"); // doc existe com av=1

    enfileirarEscrita(tabB, "salas/list/items/item-1", "item-B-pending");
    expect(tabB.queuedWrites).toHaveLength(1);

    commitWrite(server, tabA, "salas/list/items/item-1", "item-A-v2"); // serverAv=2

    const results = replayTab(tabB, server);
    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("skip");
    expect(results[0].reason).toContain("enfileirada=1<=servidor=2");
  });

  it("3: tabB enfileira doc novo, tabA confirma doc diferente — a escrita de tabB confirma", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "item-A-v1");

    enfileirarEscrita(tabB, "salas/list/items/item-2", "item-B");
    const results = replayTab(tabB, server);

    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("commit");
    expect(results[0].reason).toBe("documento_criado_enquanto_offline");
  });

  it("4: ambas tabs escrevem no mesmo path — serverAv maior protege, a de maior av commita", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "item-A-v1"); // av=1

    enfileirarEscrita(tabA, "salas/list/items/item-1", "item-A-stale");   // av=1+1=2

    commitWrite(server, tabB, "salas/list/items/item-1", "item-B-v2"); // av=2

    enfileirarEscrita(tabB, "salas/list/items/item-1", "item-B-fresh");    // av=2+1=3

    const resultsA = replayTab(tabA, server); // serverAv=2
    const resultsB = replayTab(tabB, server); // serverAv=2

    expect(resultsA[0].action).toBe("skip");  // obsoleto: 2<=2
    expect(resultsB[0].action).toBe("commit"); // novo: 3>2
  });

  it("5: múltiplas escritas obsoletas no mesmo doc são todas puladas", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "base"); // av=1

    enfileirarEscrita(tabB, "salas/list/items/item-1", "stale-1"); // av=0+1=1
    enfileirarEscrita(tabB, "salas/list/items/item-1", "stale-2"); // av=0+1=1, continua 0 pois lastKnownServerAv não foi atualizado

    const results = replayTab(tabB, server); // serverAv=1
    expect(results).toHaveLength(2);
    expect(results[0].action).toBe("skip");
    expect(results[1].action).toBe("skip");
  });

  it("6: o skip de obsoleta preserva as escritas não obsoletas — a obsoleta é pulada, a nova é confirmada", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "base"); // av=1

    enfileirarEscrita(tabB, "salas/list/items/item-1", "stale");   // av=0+1=1
    tabB.lastKnownServerAv = 5;
    enfileirarEscrita(tabB, "salas/list/items/item-1", "fresh");   // av=5+1=6

    const results = replayTab(tabB, server); // serverAv=1
    expect(results).toHaveLength(2);
    expect(results[0].action).toBe("skip");   // obsoleto: 1<=1
    expect(results[1].action).toBe("commit");  // novo: 6>1
  });

  it("7: server state avanca apos cada commit", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "v1"); // av=1
    commitWrite(server, tabA, "salas/list/items/item-1", "v2"); // av=2
    commitWrite(server, tabB, "salas/list/items/item-1", "v3"); // av=3

    const doc = server.documents.get("salas/list/items/item-1")!;
    expect(doc.authorityVersion).toBe(3);
    expect(doc.data).toBe("v3");

    enfileirarEscrita(tabA, "salas/list/items/item-1", "stale"); // av=1+1=2
    const results = replayTab(tabA, server);
    expect(results[0].action).toBe("skip"); // 2<=3
  });

  it("8: replay de escrita com av maior que o do servidor avança o servidor", () => {
    commitWrite(server, tabA, "salas/list/items/item-1", "v1"); // av=1

    tabB.lastKnownServerAv = 5;
    enfileirarEscrita(tabB, "salas/list/items/item-1", "v2-from-B"); // av=5+1=6

    const results = replayTab(tabB, server); // serverDoc av=1
    expect(results).toHaveLength(1);
    expect(results[0].action).toBe("commit");

    // nextAv = serverAv + 1 = 2 (server avanca de 1 para 2)
    const doc = server.documents.get("salas/list/items/item-1")!;
    expect(doc.authorityVersion).toBe(2);
    expect(doc.data).toBe("v2-from-B");
  });
});
