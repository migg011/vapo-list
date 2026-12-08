/**
 * Recategoriza itens que já vieram de nota fiscal, com o dicionário atual.
 *
 * A categoria é gravada no item no momento da importação; corrigir o
 * dicionário não retroage sozinho. Este script reescreve:
 *
 *   - itens vivos da sala que vieram de uma nota (`rawName`, id `nfce-` ou
 *     `originId`/`idDeOrigem` de impulso), sem tocar no que foi digitado à mão;
 *   - itens do snapshot do mês (`historico/{AAAA-MM}/itens`) com id `nfce-` ou
 *     que estão em "Extras" (a categoria de reserva é onde a falha do
 *     dicionário parava); a escolha do usuário nas demais categorias fica;
 *   - itens de cada nota do mês (`historico/{AAAA-MM}/notasFiscais[].itens`).
 *
 * Quando o mês tem o snapshot de itens, os totais por categoria são
 * recalculados a partir dos itens já recategorizados — o gasto total não muda,
 * só a distribuição. Meses antigos que só guardaram os totais (sem itens) não
 * são tocados.
 *
 * COMO RODAR:
 *
 *   npm run recategorizar:itens            # simula: mostra o que faria
 *   npm run recategorizar:itens:aplicar    # aplica de verdade
 *   npm run recategorizar:itens:backup     # só exporta o backup
 *   npm run recategorizar:itens -- --sala ID
 *
 * Ordem recomendada: primeiro `reprocessar:nomes`, depois este script — a
 * classificação usa o nome já transcrito.
 *
 * O Admin SDK ignora as rules, por isso o modo padrão é a simulação e o backup
 * com o valor anterior é obrigatório.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIAS_PADRAO, STATUS_DO_ITEM } from "../../src/constantes/categorias";
import { categorizarParaId } from "../../src/servicos/categorizacao/categorizador";
import { COLECAO_DE_ITENS } from "../../src/servicos/persistencia/esquema";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APLICAR = process.argv.includes("--apply");
const SO_BACKUP = process.argv.includes("--backup");
const PASTA_DO_BACKUP = join(RAIZ, "backup", "recategorizacao-de-itens");
const COLECAO_SALAS = "salas";
const COLECAO_HISTORICO = "historico";
const LIMITE_DE_EXEMPLOS = 12;
const CAMPOS_DO_NOME = ["nome", "name"] as const;
const CAMPOS_DA_CATEGORIA = ["idDaCategoria", "categoryId"] as const;
const CAMPOS_DO_ROTULO = ["rotuloDaCategoria", "categoryLabel"] as const;
const CAMPOS_DOS_ITENS_DO_HISTORICO = ["itens", "items"] as const;
const CAMPOS_DOS_TOTAIS = ["totaisPorCategoria", "categoryTotals"] as const;
const CAMPOS_DE_ORIGEM_DE_IMPULSO = ["originId", "idDeOrigem"] as const;

const ROTULO_E_COR_POR_ID = new Map(
  CATEGORIAS_PADRAO.map((categoria) => [categoria.id, { name: categoria.name, color: categoria.color }]),
);

interface AlteracaoDeCategoria {
  caminho: string;
  campo: string;
  antes: unknown;
  depois: unknown;
}

interface ItemBruto {
  nome: string;
  categoriaAtual: string | null;
  status: string;
  quantidade: number;
  precoUnitario: number;
  precoTotal: number;
}

function lerSalaEspecifica(): string | null {
  const indice = process.argv.indexOf("--sala");
  if (indice < 0) return null;
  return process.argv[indice + 1] ?? null;
}

async function carregarAdmin() {
  const { initializeApp, applicationDefault, getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");

  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID,
    });
  }
  return getFirestore();
}

function lerString(registro: Record<string, unknown>, campos: readonly string[]): string | null {
  for (const campo of campos) {
    const valor = registro[campo];
    if (typeof valor === "string" && valor.trim().length > 0) return valor;
  }
  return null;
}

function lerNumero(registro: Record<string, unknown>, campos: readonly string[]): number | null {
  for (const campo of campos) {
    const valor = registro[campo];
    if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  }
  return null;
}

function normalizarItem(item: Record<string, unknown>): ItemBruto | null {
  const nome = lerString(item, CAMPOS_DO_NOME);
  if (!nome) return null;
  const categoria = lerString(item, CAMPOS_DA_CATEGORIA);
  const status = lerString(item, ["status"]) ?? STATUS_DO_ITEM.PENDENTE;
  const quantidade = lerNumero(item, ["quantidade", "qty"]) ?? 1;
  const precoUnitario = lerNumero(item, ["preco", "price"]) ?? 0;
  const precoTotal = lerNumero(item, ["precoTotal", "totalPrice"]) ?? precoUnitario * quantidade;
  return { nome, categoriaAtual: categoria, status, quantidade, precoUnitario, precoTotal };
}

function subtotal(item: ItemBruto): number {
  if (Number.isFinite(item.precoTotal) && item.precoTotal >= 0) return item.precoTotal;
  const calculado = item.precoUnitario * item.quantidade;
  return Number.isFinite(calculado) ? calculado : 0;
}

function ehComprado(status: string): boolean {
  return status === STATUS_DO_ITEM.COMPRADO || status === "comprado";
}

function ehIgnorado(status: string): boolean {
  return status === STATUS_DO_ITEM.IGNORADO || status === "ignorado";
}

function veioDeNotaFiscal(idDoDocumento: string, dados: Record<string, unknown>): boolean {
  if (typeof dados.rawName === "string" && dados.rawName.trim().length > 0) return true;
  if (idDoDocumento.startsWith("nfce-")) return true;
  for (const campo of CAMPOS_DE_ORIGEM_DE_IMPULSO) {
    const valor = dados[campo];
    if (typeof valor === "string" && valor.startsWith("impulso-")) return true;
  }
  return false;
}

function categorizarItem(item: Record<string, unknown>): Record<string, unknown> | null {
  const bruto = normalizarItem(item);
  if (!bruto) return null;
  const nova = categorizarParaId(bruto.nome);
  if (nova === bruto.categoriaAtual) return null;

  const atualizado: Record<string, unknown> = { ...item };
  let alterou = false;
  for (const campo of CAMPOS_DA_CATEGORIA) {
    if (typeof item[campo] !== "string" || item[campo] === nova) continue;
    atualizado[campo] = nova;
    alterou = true;
  }
  for (const campo of CAMPOS_DO_ROTULO) {
    if (typeof item[campo] !== "string") continue;
    const rotulo = ROTULO_E_COR_POR_ID.get(nova)?.name ?? nova;
    if (item[campo] === rotulo) continue;
    atualizado[campo] = rotulo;
    alterou = true;
  }
  return alterou ? atualizado : null;
}

async function planejarItensDaSala(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  idDaSala: string,
  alteracoes: AlteracaoDeCategoria[],
): Promise<void> {
  const caminhosLidos = new Set<string>();

  for (const nomeDaColecao of [COLECAO_DE_ITENS.novo, COLECAO_DE_ITENS.antigo]) {
    const instantaneo = await db.collection(COLECAO_SALAS).doc(idDaSala).collection(nomeDaColecao).get();

    for (const documento of instantaneo.docs) {
      if (caminhosLidos.has(documento.ref.path)) continue;
      caminhosLidos.add(documento.ref.path);

      const dados = documento.data() ?? {};
      if (!veioDeNotaFiscal(documento.id, dados)) continue;

      const atualizado = categorizarItem(dados);
      if (!atualizado) continue;

      const campo = CAMPOS_DA_CATEGORIA.find((candidato) => typeof dados[candidato] === "string");
      if (!campo) continue;

      alteracoes.push({
        caminho: documento.ref.path,
        campo,
        antes: dados[campo],
        depois: atualizado[campo],
      });
    }
  }
}

/**
 * Recategoriza um array de itens do histórico. Quando `recalcularTotais` é
 * verdadeiro, os totais por categoria são refeitos a partir dos itens.
 *
 * `permitir` decide item a item: no snapshot do mês só mexemos no que veio de
 * nota (`nfce-`) ou no que está em "Extras" — o resto preserva a escolha do
 * usuário. Itens de uma nota do mês sempre podem ser recategorizados.
 */
function recategorizarItensDoHistorico(
  itens: readonly unknown[],
  recalcularTotais: boolean,
  permitir: (registro: Record<string, unknown>, bruto: ItemBruto) => boolean,
): { itens: unknown[]; totais?: Record<string, unknown>; principal?: { id: string; nome: string }; mudou: boolean } {
  let mudou = false;
  const categoriasDosItens: ItemBruto[] = [];

  const atualizados = itens.map((item) => {
    if (!item || typeof item !== "object") return item;
    const registro = item as Record<string, unknown>;
    const brutoOriginal = normalizarItem(registro);
    const atualizado = brutoOriginal && permitir(registro, brutoOriginal) ? categorizarItem(registro) : null;
    const efetivo = atualizado ?? registro;
    const bruto = normalizarItem(efetivo);
    if (bruto) categoriasDosItens.push(bruto);
    if (!atualizado) return item;
    mudou = true;
    return atualizado;
  });

  if (!recalcularTotais) return { itens: atualizados, mudou };

  const totais: Record<string, unknown> = {};
  for (const item of categoriasDosItens) {
    const categoria = item.categoriaAtual ?? "outros";
    const rotulo = ROTULO_E_COR_POR_ID.get(categoria);
    const entrada = (totais[categoria] as { name: string; color: string; spent: number; projected: number })
      ?? { name: rotulo?.name ?? categoria, color: rotulo?.color ?? "#8A867C", spent: 0, projected: 0 };
    const valor = subtotal(item);
    entrada.projected += ehIgnorado(item.status) ? 0 : valor;
    entrada.spent += ehComprado(item.status) ? valor : 0;
    totais[categoria] = entrada;
  }

  const ordenadas = Object.entries(totais).sort(
    ([, primeira], [, segunda]) => (segunda as { spent: number }).spent - (primeira as { spent: number }).spent,
  );
  const principal = ordenadas[0]
    ? { id: ordenadas[0][0], nome: (ordenadas[0][1] as { name: string }).name }
    : undefined;

  return { itens: atualizados, totais, principal, mudou };
}

/** Converte os totais canônicos para as chaves do schema em que serão gravados. */
function totaisParaSchema(
  totais: Record<string, unknown>,
  novoSchema: boolean,
): Record<string, unknown> {
  if (!novoSchema) return totais;
  return Object.fromEntries(
    Object.entries(totais).map(([id, entrada]) => {
      const valores = entrada as { name: string; color: string; spent: number; projected: number };
      return [id, { nome: valores.name, cor: valores.color, gasto: valores.spent, projetado: valores.projected }];
    }),
  );
}

interface TotalCanonico {
  name: string;
  color: string;
  spent: number;
  projected: number;
}

function lerTotaisCanonicos(totais: unknown): Map<string, TotalCanonico> {
  const mapa = new Map<string, TotalCanonico>();
  if (!totais || typeof totais !== "object") return mapa;
  for (const [id, entrada] of Object.entries(totais as Record<string, unknown>)) {
    if (!entrada || typeof entrada !== "object") continue;
    const registro = entrada as Record<string, unknown>;
    mapa.set(id, {
      name: String(registro.name ?? registro.nome ?? id),
      color: String(registro.color ?? registro.cor ?? ""),
      spent: Number(registro.spent ?? registro.gasto ?? 0),
      projected: Number(registro.projected ?? registro.projetado ?? 0),
    });
  }
  return mapa;
}

/**
 * Compara os totais por significado, não por ordem de chave: o Firestore não
 * garante a ordem dos campos de um mapa, e a idempotência não pode depender
 * disso.
 */
function totaisEquivalentes(antes: unknown, depois: unknown): boolean {
  const mapaAntes = lerTotaisCanonicos(antes);
  const mapaDepois = lerTotaisCanonicos(depois);
  if (mapaAntes.size !== mapaDepois.size) return false;
  for (const [id, valorAntes] of mapaAntes) {
    const valorDepois = mapaDepois.get(id);
    if (!valorDepois) return false;
    if (valorAntes.name !== valorDepois.name || valorAntes.color !== valorDepois.color) return false;
    if (Math.abs(valorAntes.spent - valorDepois.spent) > 0.001) return false;
    if (Math.abs(valorAntes.projected - valorDepois.projected) > 0.001) return false;
  }
  return true;
}

async function planejarHistorico(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  idDaSala: string,
  alteracoes: AlteracaoDeCategoria[],
): Promise<void> {
  const historicos = await db.collection(COLECAO_SALAS).doc(idDaSala).collection(COLECAO_HISTORICO).get();

  for (const documento of historicos.docs) {
    const dados = documento.data() ?? {};
    const atualizacao: Record<string, unknown> = {};

    const campoDosItens = CAMPOS_DOS_ITENS_DO_HISTORICO.find((campo) => Array.isArray(dados[campo]));
    const itensPrincipais = campoDosItens ? (dados[campoDosItens] as unknown[]) : null;

    if (campoDosItens && itensPrincipais && itensPrincipais.length > 0) {
      const recalculado = recategorizarItensDoHistorico(
        itensPrincipais,
        true,
        (registro, bruto) => {
          const id = typeof registro.id === "string" ? registro.id : "";
          return id.startsWith("nfce-") || bruto.categoriaAtual === "outros";
        },
      );
      const campoDosTotais = CAMPOS_DOS_TOTAIS.find((campo) => dados[campo] !== undefined) ?? CAMPOS_DOS_TOTAIS[0];
      const totaisPersistidos = totaisParaSchema(
        recalculado.totais ?? {},
        campoDosTotais === "totaisPorCategoria",
      );
      const totaisMudaram = !totaisEquivalentes(dados[campoDosTotais] ?? null, totaisPersistidos);
      const principalMudou = recalculado.principal !== undefined
        && (dados.idDaCategoriaPrincipal !== recalculado.principal.id
          || dados.nomeDaCategoriaPrincipal !== recalculado.principal.nome);

      if (recalculado.mudou) atualizacao[campoDosItens] = recalculado.itens;
      if (totaisMudaram && recalculado.totais) atualizacao[campoDosTotais] = totaisPersistidos;
      if (principalMudou && recalculado.principal) {
        atualizacao.idDaCategoriaPrincipal = recalculado.principal.id;
        atualizacao.nomeDaCategoriaPrincipal = recalculado.principal.nome;
      }
    }

    const notas = dados.notasFiscais;
    if (Array.isArray(notas)) {
      let notasMudaram = false;
      const novasNotas = notas.map((nota) => {
        if (!nota || typeof nota !== "object") return nota;
        const registro = nota as Record<string, unknown>;
        const itensDaNota = registro.itens;
        if (!Array.isArray(itensDaNota)) return nota;
        const recalculado = recategorizarItensDoHistorico(itensDaNota, false, () => true);
        if (!recalculado.mudou) return nota;
        notasMudaram = true;
        return { ...registro, itens: recalculado.itens };
      });
      if (notasMudaram) atualizacao.notasFiscais = novasNotas;
    }

    for (const [campo, depois] of Object.entries(atualizacao)) {
      alteracoes.push({
        caminho: documento.ref.path,
        campo,
        antes: dados[campo] ?? null,
        depois,
      });
    }
  }
}

async function escreverBackup(alteracoes: AlteracaoDeCategoria[]): Promise<string> {
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(PASTA_DO_BACKUP, { recursive: true });
  const arquivo = join(PASTA_DO_BACKUP, `backup-${carimbo}.json`);
  await writeFile(arquivo, JSON.stringify(alteracoes, null, 2), "utf8");
  return arquivo;
}

function imprimirExemplos(alteracoes: AlteracaoDeCategoria[]): void {
  for (const alteracao of alteracoes.slice(0, LIMITE_DE_EXEMPLOS)) {
    console.log(`  ${alteracao.caminho} [${alteracao.campo}]`);
    console.log(`    antes:  ${JSON.stringify(alteracao.antes)?.slice(0, 160)}`);
    console.log(`    depois: ${JSON.stringify(alteracao.depois)?.slice(0, 160)}`);
  }
  if (alteracoes.length > LIMITE_DE_EXEMPLOS) {
    console.log(`  ... e mais ${alteracoes.length - LIMITE_DE_EXEMPLOS} alteração(ões).`);
  }
}

async function aplicarAlteracoes(
  db: Awaited<ReturnType<typeof carregarAdmin>>,
  alteracoes: AlteracaoDeCategoria[],
): Promise<void> {
  for (const alteracao of alteracoes) {
    await db.doc(alteracao.caminho).update({ [alteracao.campo]: alteracao.depois });
  }
}

async function main(): Promise<void> {
  const salaEspecifica = lerSalaEspecifica();
  console.log(APLICAR ? "MODO APLICAÇÃO." : "MODO SIMULAÇÃO (nada é gravado). Use --apply para gravar.");

  const db = await carregarAdmin();
  const salas = salaEspecifica
    ? [await db.collection(COLECAO_SALAS).doc(salaEspecifica).get()]
    : (await db.collection(COLECAO_SALAS).get()).docs;

  const alteracoes: AlteracaoDeCategoria[] = [];

  for (const sala of salas) {
    if (!sala.exists) {
      console.log(`Sala ${sala.id} não encontrada.`);
      continue;
    }
    await planejarItensDaSala(db, sala.id, alteracoes);
    await planejarHistorico(db, sala.id, alteracoes);
  }

  const arquivoDoBackup = await escreverBackup(alteracoes);
  console.log(`\n${alteracoes.length} campo(s) de categoria a reprocessar.`);
  console.log(`Backup do valor anterior em: ${arquivoDoBackup}`);

  if (alteracoes.length > 0) imprimirExemplos(alteracoes);

  if (SO_BACKUP) {
    console.log("Só o backup foi pedido. Nada foi gravado.");
    return;
  }

  if (!APLICAR) {
    console.log("\nSimulação: rode com --apply para gravar.");
    return;
  }

  await aplicarAlteracoes(db, alteracoes);
  console.log(`\n${alteracoes.length} campo(s) atualizado(s).`);
}

main().catch((erro) => {
  console.error("Falha ao recategorizar os itens:", erro);
  process.exitCode = 1;
});
