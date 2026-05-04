/**
 * ImportButton.tsx
 *
 * Botão para abrir modal de importação em massa.
 *
 * Responsabilidade:
 * - Exibir ícone/label
 * - Gerenciar estado de modal (open/close)
 * - Renderizar ImportListModal
 *
 * Uso:
 * ```
 * <ImportButton onAddItem={addItem} />
 * ```
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Upload } from 'lucide-react';
import { ImportListModal } from './ImportListModal';
import type { ParsedItem } from '@/lib/parseSimpleList';

interface ImportButtonProps {
  onAddItem: (item: ParsedItem) => Promise<void>;
  onImportSuccess?: (count: number) => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'warning') => void;
  variant?: 'default' | 'outline' | 'ghost' | 'secondary';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  showLabel?: boolean;
}

export function ImportButton({
  onAddItem,
  onImportSuccess,
  onShowToast,
  variant = 'outline',
  size = 'sm',
  showLabel = true,
}: ImportButtonProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => setIsModalOpen(true)}
        title="Importar lista multilinha"
        className="gap-2"
      >
        <Upload className="h-4 w-4" />
        {showLabel && <span>Importar</span>}
      </Button>

      <ImportListModal
        isOpen={isModalOpen}
        onOpenChange={setIsModalOpen}
        onAddItem={onAddItem}
        onImportSuccess={onImportSuccess}
        onShowToast={onShowToast}
      />
    </>
  );
}
