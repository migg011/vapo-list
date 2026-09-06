import type { ParsedItem } from "@/lib/parseSimpleList";

export interface NFCeData {
  accessKey: string;
  state: string;
  stateName: string;
  url: string;
  raw: string;
}

export type NFCeValidationResult =
  | { valid: true; data: NFCeData }
  | { valid: false; error: string };

export interface NFCeProduct {
  name: string;
  qty: number;
  price?: number;
  totalPrice?: number;
}

export interface ParseResult {
  items: NFCeProduct[];
  totalValue?: number;
}

export type NFCeLookupResult =
  | { kind: "success"; items: ParsedItem[]; totalValue?: number; accessKey: string }
  | { kind: "error"; error: string }
  | { kind: "unavailable"; error?: string };

export interface ParserWarning {
  type: "qty_clamped" | "price_filtered" | "empty_name" | "duplicate_removed";
  message: string;
  item?: string;
}
