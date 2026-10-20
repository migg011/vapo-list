import type { ItemAnalisado } from "@/biblioteca/analisarListaDeCompras";

export interface DadosDaNfce {
  accessKey: string;
  state: string;
  stateName: string;
  url: string;
  raw: string;
}

export type ResultadoDaValidacaoDaNfce =
  | { valid: true; data: DadosDaNfce }
  | { valid: false; error: string };

export interface ProdutoDaNfce {
  name: string;
  qty: number;
  price?: number;
  totalPrice?: number;
}

export interface ResultadoDaAnalise {
  items: ProdutoDaNfce[];
  totalValue?: number;
}

export type ResultadoDaConsultaDaNfce =
  | { kind: "success"; items: ItemAnalisado[]; totalValue?: number; accessKey: string }
  | { kind: "error"; error: string }
  | { kind: "unavailable"; error?: string };

export interface AvisoDaAnalise {
  type: "qty_clamped" | "price_filtered" | "empty_name" | "duplicate_removed";
  message: string;
  item?: string;
}
