import { writeBatch, type Firestore, type DocumentReference, type FieldValue } from 'firebase/firestore';

const BATCH_LIMIT = 500;

export interface BatchOperation {
  type: 'set' | 'update' | 'delete';
  ref: DocumentReference;
  data?: Record<string, unknown>;
}

export async function executeChunkedBatch(
  db: Firestore,
  operations: BatchOperation[],
): Promise<void> {
  for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
    const chunk = operations.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const op of chunk) {
      switch (op.type) {
        case 'set':
          batch.set(op.ref, op.data!);
          break;
        case 'update':
          batch.update(op.ref, op.data! as Record<string, FieldValue>);
          break;
        case 'delete':
          batch.delete(op.ref);
          break;
      }
    }
    await batch.commit();
  }
}
