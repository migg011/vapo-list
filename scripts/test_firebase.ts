import { db, isFirebaseConfigured } from './src/lib/firebase';

console.log('isFirebaseConfigured:', isFirebaseConfigured);
console.log('db:', db ? 'Firestore inicializado' : 'Firestore NÃO inicializado');

// NOTA: Credenciais devem vir de variáveis de ambiente, nunca hardcoded
// Este script é apenas para teste local — não commit com secrets