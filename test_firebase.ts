import { db, isFirebaseConfigured } from './src/lib/firebase';

console.log('isFirebaseConfigured:', isFirebaseConfigured);
console.log('db:', db ? 'Firestore inicializado' : 'Firestore NÃO inicializado');

// Testar a lógica diretamente
const firebaseConfig = {
  apiKey: "AIzaSyAfi4i27Hi0Hvb58I9uKgC8Upg3LaRDPdI",
  authDomain: "smartshoppinglist-efc2f.firebaseapp.com",
  projectId: "smartshoppinglist-efc2f",
  storageBucket: "smartshoppinglist-efc2f.firebasestorage.app",
  messagingSenderId: "6199102989",
  appId: "1:6199102989:web:60d1565522e00bdb198f44",
};

const testIsFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  Boolean(firebaseConfig.projectId) &&
  !firebaseConfig.apiKey.includes("YOUR_") &&
  !firebaseConfig.projectId.includes("your-");

console.log('apiKey:', firebaseConfig.apiKey);
console.log('projectId:', firebaseConfig.projectId);
console.log('apiKey length:', firebaseConfig.apiKey.length);
console.log('apiKey.includes("YOUR_"):', firebaseConfig.apiKey.includes("YOUR_"));
console.log('projectId.includes("your-"):', firebaseConfig.projectId.includes("your-"));
console.log('Boolean(apiKey):', Boolean(firebaseConfig.apiKey));
console.log('Boolean(projectId):', Boolean(firebaseConfig.projectId));
console.log('testIsFirebaseConfigured:', testIsFirebaseConfigured);