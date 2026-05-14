import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface DisplayNameModalProps {
  open: boolean;
  onConfirm: (name: string) => void;
}

export function DisplayNameModal({ open, onConfirm }: DisplayNameModalProps) {
  const [name, setName] = useState("");

  const handleConfirm = () => {
    const trimmed = name.trim();
    if (trimmed) {
      onConfirm(trimmed);
      setName("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Bem-vindo ao VapoList</DialogTitle>
          <DialogDescription>
            Como devemos te chamar?
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 py-2">
          <input
            autoFocus
            type="text"
            placeholder="Ex: Miguel, Maria..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirm();
            }}
            className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
          <Button onClick={handleConfirm} disabled={!name.trim()}>
            Começar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
