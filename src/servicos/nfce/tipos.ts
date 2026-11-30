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
  /** Engine que ganhou a extração — vocabulário das métricas (P5). */
  estrategia?: EstrategiaDeExtracaoDaNfce;
  /** Nome do emitente lido do HTML, quando o portal o mostra. */
  nomeDaLoja?: string;
  /** Data de emissão (`AAAA-MM-DD`) lida do HTML, quando o portal a mostra. */
  dataDeEmissao?: string;
}

/** Engine de extração do parser — valores das métricas de análise. */
export type EstrategiaDeExtracaoDaNfce = "sefaz-am" | "columnar" | "none";

export type ResultadoDaConsultaDaNfce =
  | {
      kind: "success";
      items: ItemAnalisado[];
      totalValue?: number;
      accessKey: string;
      nomeDaLoja?: string;
      dataDeEmissao?: string;
    }
  | { kind: "error"; error: string }
  | { kind: "unavailable"; error?: string };
