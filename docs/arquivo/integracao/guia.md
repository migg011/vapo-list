
> **DOCUMENTO LEGADO — não confie no conteúdo.**
>
> Este documento descreve a arquitetura **antes** da reforma do código em
> português (fases 0 a 15 do `AGENTS.md`): os caminhos das pastas, os nomes
> dos módulos e o runtime do Gemini já não existem.
>
> A referência vigente é [`docs/architecture/OPERATIONAL_ARCHITECTURE.md`](../../architecture/OPERATIONAL_ARCHITECTURE.md).
> O mapa de nomenclatura é [`docs/GLOSSARIO.md`](../../GLOSSARIO.md).
>
> **Use este arquivo só como registro histórico.**

/**
 * GUIA DE INTEGRAÇÃO: VOZ + COMPARTILHAMENTO
 * 
 * Este arquivo documenta como integrar os novos componentes
 * VoiceButton, ShareRoomDialog e HeaderActions no projeto.
 * 
 * ESTRUTURA DE COMPONENTES:
 * ├── VoiceButton (autônomo)
 * ├── ShareRoomDialog (autônomo)
 * ├── HeaderActions (composição)
 * └── JoinRoomPage (página)
 */

// ============================================================================
// 1. INTEGRAÇÃO NO HEADER
// ============================================================================

/**
 * Option A: Integração Minimalista (Recomendada)
 * Adicione HeaderActions ao Header existente
 */

// src/components/Header/Header.tsx

import HeaderActions from '../HeaderActions/HeaderActions';
import type { useShoppingList } from '@/hooks/useShoppingList';

interface HeaderProps {
  stats: ShoppingStats;
  onMenuClick: () => void;
  list?: ReturnType<typeof useShoppingList>; // Adicione isto
}

export default function Header({ stats, onMenuClick, list }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.headerTop}>
        <div className={styles.titleSection}>
          <h1 className={styles.title}>Lista de Compras</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {/* NOVO: Adicione HeaderActions aqui */}
          {list && <HeaderActions list={list} />}
          
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Abrir menu de navegação"
            className={styles.menuButton}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>
      {/* ... resto do Header ... */}
    </header>
  );
}

// ============================================================================
// 2. INTEGRAÇÃO NO SHOPPINGAPP
// ============================================================================

/**
 * Atualize ShoppingApp para passar o hook list para Header
 */

// src/components/ShoppingApp/ShoppingApp.tsx

import HeaderActions from '../HeaderActions/HeaderActions';

export default function ShoppingApp() {
  const list = useShoppingList();
  // ... outros state ...

  return (
    <div className="app-container">
      {/* Passe o list para Header */}
      <Header
        stats={list.stats}
        onMenuClick={() => setSidebarOpen(true)}
        list={list} // NOVO
      />

      <AddForm onAdd={handleAdd} categories={list.categories} />

      {/* ... resto dos componentes ... */}
    </div>
  );
}

// ============================================================================
// 3. INTEGRAÇÃO DIRETA (Alternativa)
// ============================================================================

/**
 * Se preferir não modificar Header, use VoiceButton e ShareRoomDialog
 * diretamente em ShoppingApp
 */

// src/components/ShoppingApp/ShoppingApp.tsx

import { VoiceButton } from '../VoiceButton/VoiceButton';
import { ShareRoomDialog } from '../ShareRoomDialog/ShareRoomDialog';
import { ParsedVoiceCommand } from '@/hooks/useVoiceRecognition';

export default function ShoppingApp() {
  const list = useShoppingList();

  // Handler para comandos de voz
  const handleVoiceCommand = async (command: ParsedVoiceCommand) => {
    switch (command.action) {
      case 'add':
        list.addItem(command.itemName, 'outros');
        break;
      case 'remove':
        // Lógica para remover item
        break;
      case 'toggle_bought':
        // Lógica para marcar como comprado
        break;
      case 'toggle_skip':
        // Lógica para pular item
        break;
    }
  };

  return (
    <div>
      <div className="flex gap-2">
        <VoiceButton onCommand={handleVoiceCommand} />
        <ShareRoomDialog
          roomId={list.sharedListId}
          generateInviteLink={list.generateInviteLink}
        />
      </div>
      {/* ... resto dos componentes ... */}
    </div>
  );
}

// ============================================================================
// 4. USO INDIVIDUAL DO VOICEBUTTON
// ============================================================================

/**
 * Exemplo de uso standalone do VoiceButton
 */

import { VoiceButton } from '@/components/VoiceButton/VoiceButton';
import { ParsedVoiceCommand } from '@/hooks/useVoiceRecognition';

export function VoiceExample() {
  const handleCommand = async (command: ParsedVoiceCommand) => {
    console.log('Comando executado:', command);
    // Sua lógica aqui
  };

  return (
    <VoiceButton
      onCommand={handleCommand}
      onCommandExecuted={(cmd) => {
        console.log('Sucesso:', cmd.friendlyMessage);
      }}
      onError={(error) => {
        console.error('Erro de voz:', error);
      }}
      showLabel={true}
    />
  );
}

// ============================================================================
// 5. USO INDIVIDUAL DO SHAREROOMDIALOG
// ============================================================================

/**
 * Exemplo de uso standalone do ShareRoomDialog
 */

import { ShareRoomDialog } from '@/components/ShareRoomDialog/ShareRoomDialog';

export function ShareExample() {
  return (
    <ShareRoomDialog
      roomId="ABCD-EFGH"
      generateInviteLink={(id) => `https://app.example.com/join/${id}`}
      triggerLabel="Compartilhar"
      variant="button"
    />
  );
}

// ============================================================================
// 6. TIPOS E INTERFACES
// ============================================================================

/**
 * Importe tipos conforme necessário
 */

import type { ParsedVoiceCommand } from '@/hooks/useVoiceRecognition';
import type { VoiceButtonProps } from '@/components/VoiceButton/VoiceButton';
import type { ShareRoomDialogProps } from '@/components/ShareRoomDialog/ShareRoomDialog';
import type { HeaderActionsProps } from '@/components/HeaderActions/HeaderActions';

// ============================================================================
// 7. SUPORTE AOS NAVEGADORES
// ============================================================================

/**
 * Web Speech API Suporte:
 * - Chrome 25+
 * - Edge 79+
 * - Safari 14.1+ (limitado)
 * - Firefox (não suportado nativamente)
 *
 * Fallback automático para usuários sem suporte.
 * Verificar: voice.isSupported
 */

// ============================================================================
// 8. EXEMPLO COMPLETO DE INTEGRAÇÃO
// ============================================================================

// src/components/ShoppingApp/ShoppingApp.tsx (VERSÃO COMPLETA)

import { useEffect, useState, useCallback } from 'react';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useToast } from '@/components/ui/use-toast';
import HeaderActions from '../HeaderActions/HeaderActions';

export default function ShoppingApp() {
  const list = useShoppingList();
  const { toast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleAdd = useCallback(
    (name: string, fallback: string) => {
      const result = list.addItem(name, fallback);
      if (result.kind === 'error') {
        toast({
          title: 'Erro',
          description: result.error,
          variant: 'destructive',
        });
      }
      return result;
    },
    [list, toast]
  );

  const handleVoiceCommandExecuted = useCallback(
    (cmd) => {
      toast({
        title: '✓ Comando Executado',
        description: cmd.friendlyMessage,
        duration: 2000,
      });
    },
    [toast]
  );

  if (list.isInitializing) {
    return <div className="flex items-center justify-center h-screen">Carregando...</div>;
  }

  return (
    <div className="app">
      {/* Header com ações integradas */}
      <Header
        stats={list.stats}
        onMenuClick={() => setSidebarOpen(true)}
        list={list}
      />

      {/* Add form */}
      <AddForm onAdd={handleAdd} categories={list.categories} />

      {/* Resto da interface */}
      {/* ... */}
    </div>
  );
}

// ============================================================================
// 9. CONFIGURAÇÃO DE TAILWIND (se necessário)
// ============================================================================

/**
 * Se usar classes customizadas, adicione ao tailwind.config.ts:
 */

module.exports = {
  theme: {
    extend: {
      keyframes: {
        'pulse-ring': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.5' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
};

// ============================================================================
// 10. TREUBLESHOOTING
// ============================================================================

/**
 * PROBLEMA: VoiceButton não aparece
 * SOLUÇÃO: Verifique se Web Speech API é suportado (voice.isSupported)
 *
 * PROBLEMA: ShareRoomDialog desabilitado
 * SOLUÇÃO: Verifique se roomId está definido (list.sharedListId não é null)
 *
 * PROBLEMA: Comandos de voz não funcionam
 * SOLUÇÃO: Verifique permissões de microfone no navegador
 *
 * PROBLEMA: Memory leak no VoiceButton
 * SOLUÇÃO: Todos os listeners são limpos automaticamente no cleanup
 *
 * PROBLEMA: Toasts não aparecem
 * SOLUÇÃO: Verifique se <Toaster /> está renderizado em App.tsx
 */

// ============================================================================
// 11. PERFORMANCE TIPS
// ============================================================================

/**
 * 1. Memoize callbacks:
 *    const handleCommand = useCallback((...) => {...}, [deps])
 *
 * 2. Use HeaderActions para evitar re-renders desnecessários:
 *    - Memoiza componentes internamente
 *    - Otimiza renderizações de voz
 *
 * 3. Lazy load para SharedRoomDialog:
 *    Se não usar compartilhamento frequentemente, considere lazy loading
 *
 * 4. Audit com React DevTools Profiler
 */

// ============================================================================
// 12. TESTES (Exemplo)
// ============================================================================

/**
 * src/__tests__/VoiceButton.test.tsx
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { VoiceButton } from '@/components/VoiceButton/VoiceButton';

describe('VoiceButton', () => {
  it('renders button when supported', () => {
    const { container } = render(
      <VoiceButton onCommand={async () => {}} />
    );
    expect(container.querySelector('button')).toBeInTheDocument();
  });

  it('calls onCommand when executed', async () => {
    const mockCommand = jest.fn();
    render(
      <VoiceButton onCommand={mockCommand} />
    );
    // ... teste de execução
  });
});

// ============================================================================
// 13. ACCESSIBILITY
// ============================================================================

/**
 * VoiceButton:
 * - aria-label: Describe action
 * - aria-pressed: Indica state ativo
 * - Suporta keyboard navigation
 * - Ícone + tooltip para clareza
 *
 * ShareRoomDialog:
 * - Dialog acessível (ARIA)
 * - Copy button com feedback
 * - Input copiável
 *
 * Teste com: NVDA, JAWS, VoiceOver
 */

// ============================================================================
// FIM DO GUIA
// ============================================================================
