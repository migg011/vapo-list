import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";
import type { Item } from "@/tipos";
import { useComprasPreservadas } from "../useComprasPreservadas";

const { consultar, salvar, salvarCorrespondencia, restaurar, avisar } = vi.hoisted(() => ({
  consultar: vi.fn(), salvar: vi.fn(), salvarCorrespondencia: vi.fn(), restaurar: vi.fn(), avisar: vi.fn(),
}));

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({ useAvisoSuperior: () => ({ showToast: avisar }) }));
vi.mock("@/servicos/nfce/consultaDaNfce", () => ({ buscarHtmlDaNfce: consultar }));
vi.mock("@/servicos/persistencia/comprasPreservadas", () => ({
  salvarNotaNoHistorico: salvar,
  salvarCorrespondenciaNoHistorico: salvarCorrespondencia,
  restaurarCopiaDaLista: restaurar,
}));

const CHAVE = `13${"1".repeat(42)}`;
const DADOS: DadosDaNfce = { accessKey: CHAVE, state: "AM", stateName: "Amazonas", url: "https://sistemas.sefaz.am.gov.br", raw: "" };
const ITENS: Item[] = [{ id: "planejado", name: "Arroz", qty: 2, categoryId: "outros", status: "pending", price: 8, createdAt: 1 }];
const CONTEXTO = { idDaSala: "SALA-1", idDoDono: "pessoa", itens: ITENS, categorias: [], historico: [], estaCarregando: false };

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  consultar.mockResolvedValue({
    kind: "success", accessKey: CHAVE, totalValue: 12,
    items: [{ name: "Leite", qty: 3, categoryId: "outros", price: 4 }],
  });
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("preservação da lista durante a leitura da NFC-e", () => {
  it("guarda a nota e uma cópia da lista por sala e usuário sem mudar os itens atuais", async () => {
    const primeira = renderHook(() => useComprasPreservadas(CONTEXTO));
    act(() => primeira.result.current.receberLeitura(DADOS));
    expect(consultar).not.toHaveBeenCalled();
    await act(async () => { await primeira.result.current.processarLeitura(true); });
    expect(primeira.result.current.compras.notas).toMatchObject([{ chaveDeAcesso: CHAVE, itens: [{ name: "Leite", status: "bought" }] }]);
    expect(primeira.result.current.compras.copia?.itens).toMatchObject([{ name: "Arroz", qty: 2, status: "pending", price: 8 }]);
    expect(ITENS).toMatchObject([{ id: "planejado", qty: 2, status: "pending", price: 8 }]);
    expect(salvar).not.toHaveBeenCalled();
    primeira.unmount();

    const reaberta = renderHook((contexto) => useComprasPreservadas(contexto), { initialProps: CONTEXTO });
    expect(reaberta.result.current.compras.notas).toHaveLength(1);
    expect(reaberta.result.current.compras.notas[0].listaUtilizada).toMatchObject([{ name: "Arroz", qty: 2, status: "pending" }]);
    expect(reaberta.result.current.compras.copia).not.toBeNull();
    reaberta.rerender({ ...CONTEXTO, idDaSala: "SALA-2" });
    expect(reaberta.result.current.compras).toEqual({ notas: [], copia: null });
    reaberta.rerender({ ...CONTEXTO, idDoDono: "outra-pessoa" });
    expect(reaberta.result.current.compras).toEqual({ notas: [], copia: null });
  });

  it("mantém a nota pendente se gravar falhar e só a retira depois de registrar no mês escolhido", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(false); });
    expect(result.current.compras.copia).toBeNull();
    const [nota] = result.current.compras.notas;
    salvar.mockRejectedValueOnce(new Error("falha simulada"));
    await act(async () => { await result.current.registrarNota(nota, "2026-01"); });
    expect(result.current.compras.notas).toEqual([nota]);
    salvar.mockResolvedValueOnce({ tipo: "salva" });
    await act(async () => { await result.current.registrarNota(nota, "2026-01"); });
    expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ idDaSala: "SALA-1", chaveDoMes: "2026-01", nota }));
    expect(result.current.compras.notas).toEqual([]);
  });

  it("encaminha a cópia salva para reuso sem substituir a lista ativa", async () => {
    const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(true); });
    restaurar.mockResolvedValueOnce(1);
    await act(async () => { await result.current.reutilizarCopia(); });
    expect(restaurar).toHaveBeenCalledWith({
      idDaSala: "SALA-1", atuais: ITENS,
      copia: expect.objectContaining({ itens: [expect.objectContaining({ name: "Arroz", qty: 2 })] }),
    });
  });

  it("associa a lista a uma nota pendente sem consultar a SEFAZ de novo", async () => {
    const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(false); });
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(true); });

    expect(consultar).toHaveBeenCalledTimes(1);
    expect(result.current.compras.notas).toMatchObject([{
      chaveDeAcesso: CHAVE, listaUtilizada: [{ name: "Arroz" }],
    }]);
  });

  it("guarda o planejamento mesmo sem pedir cópia para reuso e mantém a primeira versão ao reler", async () => {
    const { result, rerender } = renderHook((contexto) => useComprasPreservadas(contexto), { initialProps: CONTEXTO });
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(false); });
    expect(result.current.compras.copia).toBeNull();
    expect(result.current.compras.notas[0].listaUtilizada).toEqual(ITENS.map(({ createdAt: _instante, ...campos }) => campos));
    rerender({ ...CONTEXTO, itens: [{ ...ITENS[0], name: "Lista modificada", qty: 9 }] });
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(false); });
    expect(result.current.compras.notas[0].listaUtilizada?.[0]).toMatchObject({ name: "Arroz", qty: 2 });
    expect(consultar).toHaveBeenCalledTimes(1);
  });

  it("confirma e desfaz uma correspondência pendente sem alterar a lista original", async () => {
    consultar.mockResolvedValueOnce({
      kind: "success", accessKey: CHAVE, totalValue: 12,
      items: [{ name: "Arroz Marca Alfa 1 kg", qty: 1, categoryId: "outros", price: 12 }],
    });
    const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
    act(() => result.current.receberLeitura(DADOS));
    await act(async () => { await result.current.processarLeitura(false); });
    const idDoComprado = result.current.compras.notas[0].itens[0].id;

    await act(async () => { await result.current.alterarCorrespondencia({
      chaveDeAcesso: CHAVE, idDoComprado, idDoPlanejado: "planejado", idAnterior: null,
    }); });
    expect(result.current.compras.notas[0].correspondencias).toEqual({ [idDoComprado]: "planejado" });
    expect(ITENS[0]).toMatchObject({ name: "Arroz", qty: 2, status: "pending", price: 8 });

    await act(async () => { await result.current.alterarCorrespondencia({
      chaveDeAcesso: CHAVE, idDoComprado, idDoPlanejado: null, idAnterior: "planejado",
    }); });
    expect(result.current.compras.notas[0].correspondencias).toEqual({});
  });
});
