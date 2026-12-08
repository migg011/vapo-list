import type { Categoria, Item } from "@/tipos";

/** Chave comparável do nome: sem caixa, sem acento, espaços colapsados. */
export function normalizarNomeDeCategoria(nome: string): string {
  return (nome ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

export interface ConsolidacaoDeCategorias {
  categorias: Categoria[];
  /** id da categoria gravada → id da categoria canônica que exibe o mesmo nome. */
  redirecionamentos: ReadonlyMap<string, string>;
}

/**
 * Consolida a lista de categorias da sala com os padrões do app.
 *
 * - O padrão é a autoridade do id e do rótulo: a cópia gravada na sala é um
 *   retrato do instante em que o usuário criou/removeu uma categoria e fica
 *   defasada quando o app renomeia um padrão (foi assim que "Outros" e
 *   "Hortifruti" velhos sobreviveram à renomeação).
 * - Categoria personalizada cujo nome coincide com outra (padrão ou já
 *   aceita) é redirecionada para a canônica. Sem isso, a sala com uma
 *   categoria própria "Frios" mostraria duas seções "Frios", porque o padrão
 *   `laticinios` passou a se chamar "Frios".
 */
export function consolidarCategorias(
  padroes: Categoria[],
  personalizadas: Categoria[],
): ConsolidacaoDeCategorias {
  const idsPadrao = new Set(padroes.map((categoria) => categoria.id));
  const idPorNome = new Map<string, string>();
  const categorias: Categoria[] = [];

  for (const padrao of padroes) {
    const nome = normalizarNomeDeCategoria(padrao.name);
    if (!idPorNome.has(nome)) idPorNome.set(nome, padrao.id);
    categorias.push(padrao);
  }

  const redirecionamentos = new Map<string, string>();

  for (const personalizada of personalizadas) {
    if (idsPadrao.has(personalizada.id)) continue;

    const nome = normalizarNomeDeCategoria(personalizada.name);
    const canonica = idPorNome.get(nome);

    if (canonica) {
      if (canonica !== personalizada.id) {
        redirecionamentos.set(personalizada.id, canonica);
      }
      continue;
    }

    idPorNome.set(nome, personalizada.id);
    categorias.push(personalizada);
  }

  return { categorias, redirecionamentos };
}

/**
 * Reaponta os itens das categorias duplicadas para a canônica.
 * Devolve a MESMA lista quando nenhum item precisa mudar.
 */
export function aplicarRedirecionamentosDeCategoria(
  itens: Item[],
  redirecionamentos: ReadonlyMap<string, string>,
): Item[] {
  if (redirecionamentos.size === 0) return itens;

  let mudou = false;
  const resultado = itens.map((item) => {
    const destino = redirecionamentos.get(item.categoryId);
    if (!destino || destino === item.categoryId) return item;
    mudou = true;
    return { ...item, categoryId: destino };
  });

  return mudou ? resultado : itens;
}
