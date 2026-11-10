import { useState, useCallback, type ReactNode } from 'react';
import { ArrowRight, Plus, LogIn } from 'lucide-react';
import { Button } from '@/componentes/ui/button';
import type { SalaDoIndice } from '@/servicos/salas/indiceDeSalas';

interface PropsDaTelaDeIniciacao {
  onCreate: () => void;
  onJoin: (code: string) => Promise<void>;
  isCreating: boolean;
  isJoining: boolean;
  canCreate: boolean;
  /** Salas do índice privado: retomar uma delas sem digitar o código. */
  salas: SalaDoIndice[];
  onSelecionarSala: (idDaSala: string) => void;
  recuperacao?: ReactNode;
}

export function TelaDeIniciacao({
  onCreate,
  onJoin,
  isCreating,
  isJoining,
  canCreate,
  salas,
  onSelecionarSala,
  recuperacao,
}: PropsDaTelaDeIniciacao) {
  const [joinCode, setJoinCode] = useState('');

  const handleJoin = useCallback(async () => {
    if (!joinCode.trim() || isJoining) return;
    await onJoin(joinCode.trim());
    setJoinCode('');
  }, [joinCode, onJoin, isJoining]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-b from-background to-muted/20">
      <div className="w-full max-w-sm space-y-8">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-200/50">
            <span className="text-2xl font-bold text-white">V</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">VapoList</h1>
          <p className="text-sm text-muted-foreground">
            Sua lista de compras compartilhada em tempo real
          </p>
        </div>

        <div className="space-y-4">
          <Button
            onClick={onCreate}
            disabled={!canCreate || isCreating}
            className="w-full h-12 text-base font-semibold gap-3 rounded-xl"
          >
            <Plus className="h-5 w-5" />
            {isCreating ? 'Criando...' : 'Criar nova lista'}
          </Button>

          {salas.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Suas salas
              </p>
              <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                {salas.map((sala) => (
                  <li key={sala.idDaSala}>
                    <button
                      type="button"
                      onClick={() => onSelecionarSala(sala.idDaSala)}
                      className="w-full rounded-xl border border-border bg-background px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-muted/60 transition-colors"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">
                          {sala.rotulo}
                        </span>
                        {sala.rotulo !== sala.idDaSala && (
                          <span className="block text-[10px] font-mono text-muted-foreground truncate">
                            {sala.idDaSala}
                          </span>
                        )}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">ou</span>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Código da lista (ABCD-1234)"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === 'Enter') handleJoin(); }}
              className="flex-1 h-12 px-4 rounded-xl border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              disabled={isJoining}
            />
            <Button
              onClick={handleJoin}
              disabled={!joinCode.trim() || isJoining}
              aria-label="Entrar na sala"
              className="h-12 px-5 gap-2 rounded-xl"
            >
              <LogIn className="h-5 w-5" />
            </Button>
          </div>
          {recuperacao}
        </div>
      </div>
    </div>
  );
}
