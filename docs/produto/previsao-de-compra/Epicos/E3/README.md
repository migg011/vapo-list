# Épico E3 — Base de preços (memória)

> **Objetivo:** Construir a memória de preços do app: para cada produto, saber quanto
> custou, quando, onde (loja/CNPJ), em que volume. A saída é **mediana** em janela de
> 90 dias, com escopo em cascata (mesma loja → todas as lojas → categoria).
>
> **Dependência:** **E0 concluído** (CNPJ/UF, metadados no Firestore, registry no Firestore).
>
> **Princípio anti-dependência:** o app **não pode depender de disciplina/constância
> do usuário**. A base de preços nasce **automaticamente** das notas fiscais lidas.
> Gamificação explicitamente rejeitada.

---

## Histórias

| Sprint | História | Título | Status |
|---|---|---|---|
| 1 | US-14 | Serviço puro de estatística de preço por produto | ✅ Entregue |
| 2 | US-15 | Normalização por unidade (500g ↔ 1kg só quando volume existe nos dois) | ✅ Entregue |
| 3 | US-16 | Escopo em cascata: mesma loja (CNPJ) → todas as lojas → categoria | ✅ Entregue |
| 4 | US-17 | Janela de 90 dias; promoção isolada não move a mediana | ✅ Entregue |
| 5 | US-18 | Cache de leitura do histórico (segunda abertura não relê tudo) | ✅ Entregue |

> **Status:** ✅ **Épico entregue em 01/12/2026** (PR #18). Desvios conscientes:
> (a) o hook é **em lote** (`useEstatisticasDePrecoDaSala`, mapa por produto) em vez de
> `useEstatisticaDePreco(produtoChave)` por item, porque o histórico já vem carregado da
> sala; (b) o cache (US-18) usa o `armazenamento` local (localStorage), não um object
> store novo no IndexedDB — a invalidação vem da versão do histórico na chave; (c) o
> **escopo padrão da lista é `todasLojas`**, porque a lista não sabe a loja da próxima
> compra. Detalhes em `AGENTS.md` §11.

---

## Dependências entre histórias

```
US-14 ──▶ US-15 ──▶ US-16 ──▶ US-17
  │                    │
  └────────────────────┘
         │
         ▼
      US-18 (cache, transversal)
```

- **US-14** é o núcleo: função pura que recebe observações (valor, data, loja, volume)
  e devolve { mediana, faixa, contagem, data da mais recente, escopo usado }.
- **US-15** garante que 500g e 1kg só são comparados quando **ambos** têm volume.
- **US-16** define a cascata de escopo (CNPJ → todas lojas → categoria).
- **US-17** impõe janela de 90 dias e robustez (mediana, não média).
- **US-18** é otimização: cache local (IndexedDB/memória) do histórico lido.

---

## Modelo de dados (entrada)

Cada observação vem de `historico/{mes}/notasFiscais[].itens[]`:

```ts
interface ObservacaoDePreco {
  produtoChave: string;      // chaveDoApelido ou fingerprint do produto
  nomeProduto: string;       // nome fiscal ou planejado
  categoriaId: string;
  valorUnitario: number;     // price (reais, 2 casas)
  volume?: { valor: number; unidade: "g"|"kg"|"ml"|"l"|"un" }; // do parser/fingerprint
  data: string;              // purchaseDate "YYYY-MM-DD"
  cnpj: string;              // 14 dígitos
  storeName: string;
}
```

## Modelo de dados (saída)

```ts
interface EstatisticaDePreco {
  mediana: number;                    // preço unitário mediano (reais)
  faixa: { min: number; max: number };
  contagem: number;                   // nº de observações na janela
  dataMaisRecente: string;            // "YYYY-MM-DD"
  escopoUsado: "mesmaLoja" | "todasLojas" | "categoria";
  unidadeNormalizada?: string;        // ex.: "kg" se US-15 aplicou
}
```

---

## Gates de saída do épico

Todas as 5 sprints verdes:

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

(US-14 a US-17 são serviços puros — sem `firestore.rules`; US-18 pode tocar
`foraLinha/` mas não rules).

---

## Notas de implementação

- **Serviço puro:** `src/servicos/analises/estatisticaDePreco.ts` — sem I/O,
  testável com arrays mockados. Zero dependências de Firebase/UI.
- **Fingerprint:** usar `servicos/semantico/fingerprint.ts` (`marca`/`produto`/
  `variante`/`volume`) para agrupar observações do mesmo produto.
- **Volume:** vem do parser da NFC-e (`normalizarNomeDaNfce` extrai volume) e
  do fingerprint. Se não houver volume nos dois lados, **não** normaliza (US-15).
- **Mediana vs média:** mediana é robusta a outliers (promoção isolada).
- **Janela 90 dias:** cortar observações com `data < hoje - 90 dias`.
- **Cache (US-18):** IndexedDB via `foraLinha/armazenamento.ts` ou React Query
  (se adotar). Chave: `precos:{produtoChave}:{escopo}`. TTL: 24h ou invalidação
  ao registrar nova nota.