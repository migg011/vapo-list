/**
 * Schema persistido do Firestore — fonte única da verdade (AGENTS §3.4).
 *
 * Este arquivo é o ÚNICO lugar do projeto que sabe como o documento se
 * chama no Firestore. Nenhum outro módulo pode renomear um campo ou uma
 * coleção: quem precisa falar com o Firestore passa pelo adaptador em
 * `servicos/persistencia/`.
 *
 * A migração da fase 14 trocou os nomes em inglês por português. Durante a
 * janela de 2 semanas (as rules aceitando os dois esquemas), o app ESCREVE
 * o nome novo e LÊ os dois — por isso cada mapa guarda o par
 * `domínio -> persistido novo`, e o nome antigo é a própria chave do
 * domínio (que ainda está em inglês e muda numa fase própria).
 *
 * O script de migração (`scripts/migracao/`) importa este arquivo
 * diretamente: é a mesma fonte, sem cópia.
 */

/** Chave do domínio -> nome do campo no Firestore (o novo). */
export type MapeamentoDeCampos = Record<string, string>;

/** Nome no Firestore: o novo e o antigo, para a janela de transição. */
export interface NomeDeColecao {
  novo: string;
  antigo: string;
}

/* ---------- coleções ---------- */

export const COLECAO_DE_ITENS: NomeDeColecao = { novo: "itens", antigo: "items" };
export const COLECAO_DE_MAPEAMENTOS: NomeDeColecao = {
  novo: "mapeamentosProduto",
  antigo: "product_mappings",
};
export const COLECAO_DE_DICIONARIO: NomeDeColecao = {
  novo: "dicionarioSemantico",
  antigo: "semanticDictionary",
};

/**
 * O índice PRIVADO de salas do usuário (`perfis/{uid}/salas/{salaId}`).
 * A coleção nasceu já em PT-BR — não existe esquema antigo para migrar.
 */
export const COLECAO_DE_PERFIS = "perfis";
export const SUBCOLECAO_DE_SALAS_DO_PERFIL = "salas";

/* ---------- documento do item ---------- */

export const CAMPOS_DO_ITEM: MapeamentoDeCampos = {
  name: "nome",
  categoryId: "idDaCategoria",
  categoryLabel: "rotuloDaCategoria",
  qty: "quantidade",
  status: "status",
  price: "preco",
  totalPrice: "precoTotal",
  createdAt: "criadoEm",
  updatedAt: "atualizadoEm",
  editVersion: "versaoDeEdicao",
  semanticVersion: "versaoSemantica",
  authorityVersion: "versaoDeAutoridade",
  originId: "idDeOrigem",
  displayName: "nomeDeExibicao",
  canonicalName: "nomeCanonico",
  canonicalFingerprint: "impressaoDigitalCanonica",
  normalizerVersion: "versaoDoNormalizador",
  source: "origem",
  reviewed: "revisado",
  confidence: "confianca",
  rawPrices: "precosBrutos",
  financialIntegrity: "integridadeFinanceira",
  financialConfidence: "confiancaFinanceira",
};

/* ---------- documento da sala ---------- */

export const CAMPOS_DA_SALA: MapeamentoDeCampos = {
  ownerId: "idDoDono",
  ownerName: "nomeDoDono",
  lastActivity: "ultimaAtividade",
  status: "status",
  categories: "categorias",
  customCategories: "categoriasPersonalizadas",
};

/* ---------- documento do participante ---------- */

export const CAMPOS_DO_PARTICIPANTE: MapeamentoDeCampos = {
  uid: "uid",
  name: "nome",
  joinedAt: "entrouEm",
};

/* ---------- documento da sala no perfil privado ---------- */

/**
 * O rótulo é metainformação privada: vive só aqui, nunca no documento da
 * sala (compartilhado com os participantes). O mapa nasceu em PT-BR e existe
 * para o domínio poder evoluir sem tocar no que já foi gravado.
 */
export const CAMPOS_DA_SALA_DO_USUARIO: MapeamentoDeCampos = {
  rotulo: "rotulo",
  papel: "papel",
  criadaEm: "criadaEm",
  atualizadaEm: "atualizadaEm",
};

/* ---------- documento do histórico ---------- */

export const CAMPOS_DO_HISTORICO: MapeamentoDeCampos = {
  monthName: "nomeDoMes",
  finalizedAt: "finalizadoEm",
  totalSpent: "gastoTotal",
  totalProjected: "projetadoTotal",
  itemsCount: "quantidadeDeItens",
  items: "itens",
  categoryTotals: "totaisPorCategoria",
  topCategoryId: "idDaCategoriaPrincipal",
  topCategoryName: "nomeDaCategoriaPrincipal",
};

/** O item congelado dentro do snapshot do histórico. */
export const CAMPOS_DO_ITEM_HISTORICO: MapeamentoDeCampos = {
  id: "id",
  name: "nome",
  categoryId: "idDaCategoria",
  qty: "quantidade",
  status: "status",
  price: "preco",
  totalPrice: "precoTotal",
};

export const CAMPOS_DA_NOTA_FISCAL: MapeamentoDeCampos = {
  chaveDeAcesso: "chaveDeAcesso",
  quantidadeDeItens: "quantidadeDeItens",
  total: "total",
  nomeDaLoja: "nomeDaLoja",
  dataDeEmissao: "dataDeEmissao",
  cnpj: "cnpj",
  uf: "uf",
  itens: "itens",
  listaUtilizada: "listaUtilizada",
  correspondencias: "correspondencias",
};

/**
 * Apelido aprendido na conferência (`salas/{sala}/apelidos/{chave}`).
 * Nasceu em PT-BR — o mapa é a declaração do contrato, não uma tradução.
 */
export const CAMPOS_DO_APELIDO: MapeamentoDeCampos = {
  chaveFiscal: "chaveFiscal",
  rotuloFiscal: "rotuloFiscal",
  nomePlanejado: "nomePlanejado",
  fingerprintPlanejado: "fingerprintPlanejado",
  confirmadoEm: "confirmadoEm",
  origem: "origem",
};

/** Cada entrada do mapa de totais por categoria. */
export const CAMPOS_DO_TOTAL_DE_CATEGORIA: MapeamentoDeCampos = {
  name: "nome",
  color: "cor",
  spent: "gasto",
  projected: "projetado",
};

/* ---------- documento do mapeamento de produto ---------- */

export const CAMPOS_DO_MAPEAMENTO: MapeamentoDeCampos = {
  displayName: "nomeDeExibicao",
  categoryId: "idDaCategoria",
  categoryLabel: "rotuloDaCategoria",
  updatedAt: "atualizadoEm",
};

/* ---------- documento do dicionário semântico ---------- */

export const CAMPOS_DO_DICIONARIO: MapeamentoDeCampos = {
  canonicalFingerprint: "impressaoDigitalCanonica",
  canonicalName: "nomeCanonico",
  displayName: "nomeDeExibicao",
  categoryId: "idDaCategoria",
  categoryLabel: "rotuloDaCategoria",
  source: "origem",
  confidence: "confianca",
  reviewed: "revisado",
  normalizerVersion: "versaoDoNormalizador",
  updatedAt: "atualizadoEm",
  eans: "eans",
};

/* ---------- valores de enum persistidos ---------- */

export const VALOR_DO_STATUS: Record<string, string> = {
  pending: "pendente",
  bought: "comprado",
  skip: "ignorado",
};

export const VALOR_DA_ORIGEM: Record<string, string> = {
  heuristic: "heuristica",
  ai: "ia",
  fallback: "reserva",
  manual: "manual",
};

export const VALOR_DO_STATUS_DA_SALA: Record<string, string> = {
  active: "ativa",
  deleted: "excluida",
};

/**
 * Os mapas por tipo de documento, para o script de migração percorrer tudo
 * sem duplicar a lista de campos.
 */
export const MAPAS_POR_DOCUMENTO: Record<string, MapeamentoDeCampos> = {
  item: CAMPOS_DO_ITEM,
  sala: CAMPOS_DA_SALA,
  participante: CAMPOS_DO_PARTICIPANTE,
  salaDoUsuario: CAMPOS_DA_SALA_DO_USUARIO,
  historico: CAMPOS_DO_HISTORICO,
  itemDoHistorico: CAMPOS_DO_ITEM_HISTORICO,
  notaFiscal: CAMPOS_DA_NOTA_FISCAL,
  totalDeCategoria: CAMPOS_DO_TOTAL_DE_CATEGORIA,
  apelido: CAMPOS_DO_APELIDO,
  mapeamento: CAMPOS_DO_MAPEAMENTO,
  dicionario: CAMPOS_DO_DICIONARIO,
};

/**
 * Uma estrutura aninhada dentro de um documento: a lista de itens congelados
 * do histórico, os totais por categoria.
 *
 * Sem esta descrição, a tradução do app e a do script divergiriam: o script
 * renomearia o aninhado e o app não leria — o histórico quebraria depois
 * da migração. A descrição é a mesma para os dois lados.
 */
export interface Subdocumento {
  /** A chave no DOMÍNIO (o mapa do documento diz o nome persistido). */
  chave: string;
  /** O mapa dos campos de cada subdocumento. */
  mapa: MapeamentoDeCampos;
  /** Verdadeiro quando o campo guarda um mapa por chave, e não uma lista. */
  porChave?: boolean;
}

export const SUBDOCUMENTOS: Record<string, Subdocumento[]> = {
  historico: [
    { chave: "items", mapa: CAMPOS_DO_ITEM_HISTORICO },
    { chave: "listaUtilizada", mapa: CAMPOS_DO_ITEM_HISTORICO },
    { chave: "categoryTotals", mapa: CAMPOS_DO_TOTAL_DE_CATEGORIA, porChave: true },
    { chave: "notasFiscais", mapa: CAMPOS_DA_NOTA_FISCAL },
  ],
  notaFiscal: [
    { chave: "itens", mapa: CAMPOS_DO_ITEM_HISTORICO },
    { chave: "listaUtilizada", mapa: CAMPOS_DO_ITEM_HISTORICO },
  ],
};
