import { writeBatch, type Firestore, type DocumentReference, type FieldValue } from '@/servicos/persistencia/firestore';

const LIMITE_DE_LOTE = 500;

export interface OperacaoDeLote {
  tipo: 'set' | 'update' | 'delete';
  referencia: DocumentReference;
  dados?: Record<string, unknown>;
}

export async function executarLoteEmPartes(
  db: Firestore,
  operacoes: OperacaoDeLote[],
): Promise<void> {
  for (let i = 0; i < operacoes.length; i += LIMITE_DE_LOTE) {
    const parte = operacoes.slice(i, i + LIMITE_DE_LOTE);
    const batch = writeBatch(db);
    for (const operacao of parte) {
      switch (operacao.tipo) {
        case 'set':
          batch.set(operacao.referencia, operacao.dados!);
          break;
        case 'update':
          batch.update(operacao.referencia, operacao.dados! as Record<string, FieldValue>);
          break;
        case 'delete':
          batch.delete(operacao.referencia);
          break;
      }
    }
    await batch.commit();
  }
}
