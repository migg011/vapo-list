// Core hooks - Infraestrutura e sincronização
export * from './core/useFirebaseSync';
export * from './core/useRoomManagement';

// Items hooks - Operações com itens e categorias
export * from './items/useItemOperations';
export * from './items/useCategoryManagement';

// Templates/History hooks - Histórico e templates
export * from './templates/useBaseListManagement';
export * from './templates/useHistoryManagement';

// Computed hooks - Dados derivados/calculados
export * from './computed/useShoppingListStats';

// Main orchestrator
export { useShoppingList } from './useShoppingList';

// Utilities
export { useFeedbackToast } from './useFeedbackToast';
export { useFeedback } from './useFeedback';
export { useVoiceRecognition } from './useVoiceRecognition';
export { useFirestoreSync } from './useFirestoreSync';
export { useMediaQuery as useMobile } from './use-mobile';
