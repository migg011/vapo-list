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
  unit?: string;
}

export type NFCeLookupResult =
  | { kind: "success"; items: ParsedItem[] }
  | { kind: "error"; error: string }
  | { kind: "unavailable"; error?: string };
