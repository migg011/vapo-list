import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => new Map<string, number>());
const removed = vi.hoisted(() => [] as string[]);
const encerradas = vi.hoisted(() => [] as string[]);
const failParticipants = vi.hoisted(() => ({ enabled: false }));
vi.mock('@/biblioteca/firebase', () => ({ db: 'test-database' }));
vi.mock('@/servicos/persistencia/firestore', () => ({
  collection: (_database: unknown, ...parts: string[]) => parts.join('/'),
  doc: (_database: unknown, ...parts: string[]) => parts.join('/'),
  getDocs: async (path: string) => {
    const count = database.get(path) ?? 0;
    return { empty: count === 0, docs: Array.from({ length: count }, (_, index) => ({ ref: `${path}/${index}` })) };
  },
  writeBatch: () => {
    const paths: string[] = [];
    return {
      update: (path: string, dados: { status: string }) => {
        if (dados.status === 'deleted') encerradas.push(path);
      },
      delete: (path: string) => { paths.push(path); },
      commit: async () => {
        if (failParticipants.enabled && paths.some((path) => path.includes('/participantes/'))) throw new Error('Recusa simulada');
        for (const path of paths) {
          const parent = path.slice(0, path.lastIndexOf('/'));
          database.set(parent, (database.get(parent) ?? 0) - 1);
          removed.push(path);
        }
      },
    };
  },
  deleteDoc: async (path: string) => { removed.push(path); },
}));

import { excluirSalaEmCascata } from '../limpezaDaSala';

beforeEach(() => {
  database.clear();
  removed.length = 0;
  encerradas.length = 0;
  failParticipants.enabled = false;
});

describe('Exclusão da sala', () => {
  it('apaga itens, histórico e vínculos antes de remover a sala', async () => {
    for (const collection of ['items', 'historico', 'participantes', 'bloqueios']) database.set(`salas/TEST-ROOM/${collection}`, 1);
    await expect(excluirSalaEmCascata('TEST-ROOM')).resolves.toEqual({ sucesso: true });
    expect(encerradas).toEqual(['salas/TEST-ROOM']);
    expect(removed).toEqual(['salas/TEST-ROOM/items/0', 'salas/TEST-ROOM/historico/0', 'salas/TEST-ROOM/participantes/0', 'salas/TEST-ROOM/bloqueios/0', 'salas/TEST-ROOM']);
  });

  it('mantém o documento da sala quando falha ao remover participantes', async () => {
    database.set('salas/TEST-ROOM/participantes', 1);
    failParticipants.enabled = true;
    await expect(excluirSalaEmCascata('TEST-ROOM')).resolves.toEqual({ sucesso: false, erro: 'Recusa simulada' });
    expect(removed).not.toContain('salas/TEST-ROOM');
  });

  it('remove vínculos em mais de um lote para salas grandes', async () => {
    database.set('salas/TEST-ROOM/participantes', 501);
    await expect(excluirSalaEmCascata('TEST-ROOM')).resolves.toEqual({ sucesso: true });
    expect(removed).toHaveLength(502);
    expect(removed[removed.length - 1]).toBe('salas/TEST-ROOM');
  });
});
