# Contrato — Sprint E3-1: Serviço puro de estatística de preço por produto

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

A base de preços nasce das notas fiscais lidas. Para cada produto, precisamos
saber: **quanto custou, quando, onde, em que volume**. A saída é uma estatística
pura (mediana, faixa, contagem, data da mais recente, escopo usado) — **sem UI,
sem Firebase, sem I/O**.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-14 | Função pura `calcularEstatisticaDePreco(observacoes, opcoes?)` |
| US-14b | Entrada: `ObservacaoDePreco[]` (valor, data, loja, volume, CNPJ, categoria) |
| US-14c | Saída: `EstatisticaDePreco` (mediana, faixa, contagem, dataMaisRecente, escopoUsado) |
| US-14d | Agrupamento por fingerprint do produto (`marca`/`produto`/`variante`/`volume`) |

**Fora de escopo:** normalização por unidade (US-15), escopo cascata (US-16),
janela 90d (US-17), cache (US-18), UI.

---

## 3. Modelo de dados

```ts
// Entrada
interface ObservacaoDePreco {
  produtoChave: string;           // fingerprint (64 hex) ou chaveDoApelido
  nomeProduto: string;            // para debug/log
  categoriaId: string;
  valorUnitario: number;          // price em reais (2 casas)
  volume?: { valor: number; unidade: "g"|"kg"|"ml"|"l"|"un" };
  data: string;                   // "YYYY-MM-DD"
  cnpj: string;                   // 14 dígitos
  storeName: string;
}

// Saída
interface EstatisticaDePreco {
  mediana: number;
  faixa: { min: number; max: number };
  contagem: number;
  dataMaisRecente: string;        // "YYYY-MM-DD"
  escopoUsado: "mesmaLoja" | "todasLojas" | "categoria";
  unidadeNormalizada?: string;    // se US-15 aplicou depois
}
```

---

## 4. Comportamento exigido

1. Função pura em `src/servicos/analises/estatisticaDePreco.ts`:
   ```ts
   export function calcularEstatisticaDePreco(
     observacoes: readonly ObservacaoDePreco[],
     opcoes?: { escopo?: "mesmaLoja" | "todasLojas" | "categoria"; cnpjAlvo?: string; categoriaAlvo?: string; janelaDias?: number }
   ): EstatisticaDePreco | null
   ```
2. **Agrupamento:** por `produtoChave` (fingerprint). Observações de chaves diferentes
   não se misturam.
3. **Filtro por escopo** (opcional, default "todasLojas"):
   - `mesmaLoja`: só observações com `cnpj === cnpjAlvo`
   - `todasLojas`: todas as observações do produto
   - `categoria`: todas com `categoriaId === categoriaAlvo`
4. **Cálculo da mediana:** ordenar `valorUnitario`, pegar o do meio (par = média dos dois centrais).
5. **Faixa:** min e max do array filtrado.
6. **Contagem:** `observacoesFiltradas.length`.
7. **Data mais recente:** max de `data` (string ISO "YYYY-MM-DD" compara lexicograficamente).
8. **Retorno `null`** se `contagem === 0` (sem observações no escopo).
9. **Zero dependências externas** — só `servicos/semantico/fingerprint.ts` para
   gerar `produtoChave` se vier nome bruto (opcional).

---

## 5. Invariantes

- ✅ Função **pura** — mesma entrada → mesma saída, sem efeitos colaterais.
- ❌ Nenhum `fetch`, `localStorage`, Firebase, `Date.now()` (recebe data como parâmetro se precisar).
- ❌ Nenhuma escrita.
- ✅ Tipagem estrita, nomes PT-BR, testes em `__tests__/`.

---

## 6. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/servicos/analises/estatisticaDePreco.ts` | **novo** — função principal |
| `src/servicos/analises/__tests__/estatisticaDePreco.test.ts` | **novo** — testes puros (muitos casos) |
| `src/servicos/analises/index.ts` | barrel export |

**Não tocar:** `firestore.rules`, `esquema.ts`, `traducao.ts`, UI, hooks, componentes.

---

## 7. Critérios de aceite (testáveis)

1. 5 observações mesma loja, valores [10, 12, 11, 13, 11] → mediana 11, faixa 10–13, contagem 5.
2. 4 observações (par) [10, 12, 11, 13] → mediana 11.5 (média dos dois centrais).
3. Escopo `mesmaLoja` com `cnpjAlvo` filtra só observações daquele CNPJ.
4. Escopo `categoria` com `categoriaAlvo` filtra só daquela categoria.
5. Janela `janelaDias: 90` descarta observações antigas (data < hoje - 90).
6. Observações de chaves diferentes (produtos diferentes) → estatísticas separadas.
7. Array vazio ou filtro que zera → `null`.
8. Volume ignorado nesta sprint (US-15 faz depois).

---

## 8. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `feat(analises): estatistica pura de preco por produto`. PR para `dev`.

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Fingerprint instável (nome fiscal varia) | US-14 usa `produtoChave` já calculado; fingerprint vem do `semantico/fingerprint.ts` que normaliza |
| Muitas observações (performance) | Array puro em memória; O(n log n) pela ordenação; n = observações de 1 produto em 90 dias — tipicamente < 50 |
| Mediana com valores outliers | Mediana é robusta; US-17 valida com teste de outlier |