import { writeBatch, type Firestore, type DocumentReference, type FieldValue } from '@/servicos/persistencia/firestore';
import { LIMITE_DE_OPERACOES_POR_LOTE } from '@/servicos/persistencia/limites';

/**
 * Operação de um lote atômico. União discriminada por `tipo`: set/update
 * exigem payload, delete não o aceita — o compilador impede um delete com
 * dados e um update sem eles.
 */
export type OperacaoDeLote =
  | {
      tipo: 'set' | 'update';
      referencia: DocumentReference;
      dados: Record<string, unknown>;
    }
  | {
      tipo: 'delete';
      referencia: DocumentReference;
    };

export async function executarLoteEmPartes(
  db: Firestore,
  operacoes: OperacaoDeLote[],
): Promise<void> {
  for (let i = 0; i < operacoes.length; i += LIMITE_DE_OPERACOES_POR_LOTE) {
    const parte = operacoes.slice(i, i + LIMITE_DE_OPERACOES_POR_LOTE);
    const batch = writeBatch(db);
    for (const operacao of parte) {
      switch (operacao.tipo) {
        case 'set':
          batch.set(operacao.referencia, operacao.dados);
          break;
        case 'update':
          batch.update(operacao.referencia, operacao.dados as Record<string, FieldValue>);
          break;
        case 'delete':
          batch.delete(operacao.referencia);
          break;
      }
    }
    await batch.commit();
  }
}
