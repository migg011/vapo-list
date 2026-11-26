import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gerarIdDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";
import type { Item, RegistroDoHistorico } from "@/tipos";
import { useComprasPreservadas } from "../useComprasPreservadas";
import type { MapaDeApelidos, OpcoesDaLeituraDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import { ErroDePersistencia } from "@/servicos/erros/erros";

const {
  consultar, salvar, salvarCorrespondencia, restaurar, avisar,
  carregarApelidos, registrarApelidoDeProduto, esquecerApelidoDeProduto,
} = vi.hoisted(() => ({
  consultar: vi.fn(), salvar: vi.fn(), salvarCorrespondencia: vi.fn(), restaurar: vi.fn(), avisar: vi.fn(),
  carregarApelidos: vi.fn(), registrarApelidoDeProduto: vi.fn(), esquecerApelidoDeProduto: vi.fn(),
}));

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({ useAvisoSuperior: () => ({ showToast: avisar }) }));
vi.mock("@/utilitarios/registroDeDegradacao", () => ({ registrarDegradacao: vi.fn() }));
vi.mock("@/servicos/nfce/consultaDaNfce", () => ({ buscarHtmlDaNfce: consultar }));
vi.mock("@/servicos/persistencia/comprasPreservadas", () => ({
  salvarNotaNoHistorico: salvar,
  salvarCorrespondenciaNoHistorico: salvarCorrespondencia,
  restaurarCopiaDaLista: restaurar,
}));
vi.mock("@/servicos/salas/apelidosDeProduto", () => ({
  carregarApelidos,
  registrarApelidoDeProduto,
  esquecerApelidoDeProduto,
}));

const CHAVE = `13${"1".repeat(42)}`;
const DADOS: DadosDaNfce = { accessKey: CHAVE, state: "AM", stateName: "Amazonas", url: "https://sistemas.sefaz.am.gov.br", raw: "" };
const ITENS: Item[] = [{ id: "planejado", name: "Arroz", qty: 2, categoryId: "outros", status: "pending", price: 8, createdAt: 1 }];
const CONTEXTO = { idDaSala: "SALA-1", idDoDono: "pessoa", itens: ITENS, categorias: [], historico: [], estaCarregando: false };
const MAPA_APRENDIDO: MapaDeApelidos = {
  chave: { chaveFiscal: "chave", rotuloFiscal: "Arroz Marca Alfa", nomePlanejado: "Arroz", confirmadoEm: 1, origem: "manual" },
};

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  carregarApelidos.mockImplementation((opcoes: OpcoesDaLeituraDeApelidos) => {
    opcoes.aoAtualizar({});
    return vi.fn();
  });
  registrarApelidoDeProduto.mockResolvedValue({
    chaveFiscal: "chave", rotuloFiscal: "produto", nomePlanejado: "planejado", confirmadoEm: 1, origem: "manual",
  });
  esquecerApelidoDeProduto.mockResolvedValue(undefined);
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
  it("reflete aprendizagem e remoção em dois aparelhos sem remontar a sala", () => {
    const primeiro = renderHook(() => useComprasPreservadas(CONTEXTO));
    const segundo = renderHook(() => useComprasPreservadas({ ...CONTEXTO, idDoDono: "outra-pessoa" }));
    const observacoes: OpcoesDaLeituraDeApelidos[] = carregarApelidos.mock.calls.map(([opcoes]) => opcoes);
    const itensAntes = JSON.stringify(ITENS);
    act(() => { observacoes.forEach((observacao) => observacao.aoAtualizar(MAPA_APRENDIDO)); });
    expect(primeiro.result.current.apelidos).toEqual(MAPA_APRENDIDO);
    expect(segundo.result.current.apelidos).toEqual(MAPA_APRENDIDO);
    act(() => { observacoes.forEach((observacao) => observacao.aoAtualizar({})); });
    expect(primeiro.result.current.apelidos).toEqual({});
    expect(segundo.result.current.apelidos).toEqual({});
    expect(carregarApelidos).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(ITENS)).toBe(itensAntes);
    expect(salvar).not.toHaveBeenCalled();
    expect(salvarCorrespondencia).not.toHaveBeenCalled();
  });

  it("cancela ao trocar de sala e desmontar, ignorando eventos e falhas antigos", () => {
    const cancelarPrimeira = vi.fn();
    const cancelarSegunda = vi.fn();
    carregarApelidos.mockReturnValueOnce(cancelarPrimeira).mockReturnValueOnce(cancelarSegunda);
    const { result, rerender, unmount } = renderHook((contexto) => useComprasPreservadas(contexto), { initialProps: CONTEXTO });
    const primeira: OpcoesDaLeituraDeApelidos = carregarApelidos.mock.calls[0][0];
    act(() => primeira.aoAtualizar(MAPA_APRENDIDO));
    expect(result.current.apelidos).toEqual(MAPA_APRENDIDO);
    rerender({ ...CONTEXTO, idDaSala: "SALA-2" });
    expect(cancelarPrimeira).toHaveBeenCalledTimes(1);
    expect(result.current.apelidos).toEqual({});
    act(() => {
      primeira.aoAtualizar(MAPA_APRENDIDO);
      primeira.aoFalhar(new ErroDePersistencia("Falha atrasada."));
    });
    expect(result.current.apelidos).toEqual({});
    expect(registrarDegradacao).not.toHaveBeenCalled();
    const segunda: OpcoesDaLeituraDeApelidos = carregarApelidos.mock.calls[1][0];
    act(() => segunda.aoAtualizar(MAPA_APRENDIDO));
    expect(result.current.apelidos).toEqual(MAPA_APRENDIDO);
    unmount();
    expect(cancelarSegunda).toHaveBeenCalledTimes(1);
    act(() => segunda.aoFalhar(new ErroDePersistencia("Falha depois da desmontagem.")));
    expect(registrarDegradacao).not.toHaveBeenCalled();
  });

  it("mantém os últimos apelidos e registra a falha da assinatura sem quebrar a tela", () => {
    const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
    const observacao: OpcoesDaLeituraDeApelidos = carregarApelidos.mock.calls[0][0];
    const causa = new ErroDePersistencia("Falha simulada na assinatura.");
    act(() => observacao.aoAtualizar(MAPA_APRENDIDO));
    act(() => observacao.aoFalhar(causa));
    expect(result.current.apelidos).toEqual(MAPA_APRENDIDO);
    expect(registrarDegradacao).toHaveBeenCalledWith(expect.objectContaining({ modulo: "ApelidosDeProduto", chave: "carregar-apelidos", causa }));
    expect(avisar).not.toHaveBeenCalled();
  });

  it("não aceita a assinatura antiga quando volta para a mesma sala", () => {
    const { result, rerender } = renderHook((contexto) => useComprasPreservadas(contexto), { initialProps: CONTEXTO });
    const antiga: OpcoesDaLeituraDeApelidos = carregarApelidos.mock.calls[0][0];
    rerender({ ...CONTEXTO, idDaSala: "SALA-2" });
    rerender(CONTEXTO);
    const atual: OpcoesDaLeituraDeApelidos = carregarApelidos.mock.calls[2][0];
    act(() => atual.aoAtualizar(MAPA_APRENDIDO));
    act(() => antiga.aoAtualizar({}));
    expect(result.current.apelidos).toEqual(MAPA_APRENDIDO);
  });

  it("trata falha ao iniciar a assinatura e não assina sem sala", () => {
    carregarApelidos.mockImplementationOnce(() => { throw new ErroDePersistencia("Banco indisponível."); });
    const primeira = renderHook(() => useComprasPreservadas(CONTEXTO));
    expect(primeira.result.current.apelidos).toEqual({});
    expect(registrarDegradacao).toHaveBeenCalledWith(expect.objectContaining({ chave: "carregar-apelidos" }));
    renderHook(() => useComprasPreservadas({ ...CONTEXTO, idDaSala: null }));
    expect(carregarApelidos).toHaveBeenCalledTimes(1);
  });

  it("guarda a nota e uma cópia da lista por sala e usuário sem mudar os itens atuais", async () => {
    const primeira = renderHook(() => useComprasPreservadas(CONTEXTO));
    await act(async () => { await Promise.resolve(); });
    act(() => primeira.result.current.receberLeitura(DADOS));
    expect(consultar).not.toHaveBeenCalled();
    await act(async () => { await primeira.result.current.processarLeitura(true); });
    expect(primeira.result.current.compras.notas).toMatchObject([{ chaveDeAcesso: CHAVE, itens: [{ name: "Leite", status: "bought" }] }]);
    expect(primeira.result.current.compras.copia?.itens).toMatchObject([{ name: "Arroz", qty: 2, status: "pending", price: 8 }]);
    expect(ITENS).toMatchObject([{ id: "planejado", qty: 2, status: "pending", price: 8 }]);
    expect(salvar).not.toHaveBeenCalled();
    primeira.unmount();

    const reaberta = renderHook((contexto) => useComprasPreservadas(contexto), { initialProps: CONTEXTO });
    await act(async () => { await Promise.resolve(); });
    expect(reaberta.result.current.compras.notas).toHaveLength(1);
    expect(reaberta.result.current.compras.notas[0].listaUtilizada).toMatchObject([{ name: "Arroz", qty: 2, status: "pending" }]);
    expect(reaberta.result.current.compras.copia).not.toBeNull();
    reaberta.rerender({ ...CONTEXTO, idDaSala: "SALA-2" });
    await act(async () => { await Promise.resolve(); });
    expect(reaberta.result.current.compras).toEqual({ notas: [], copia: null });
    reaberta.rerender({ ...CONTEXTO, idDoDono: "outra-pessoa" });
    await act(async () => { await Promise.resolve(); });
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

  it("aprende o par confirmado e mantém a confirmação mesmo se o apelido falhar", async () => {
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
    expect(registrarApelidoDeProduto).toHaveBeenCalledWith({
      idDaSala: "SALA-1", nomeFiscal: "Arroz Marca Alfa 1 kg", nomePlanejado: "Arroz",
    });

    await act(async () => { await result.current.alterarCorrespondencia({
      chaveDeAcesso: CHAVE, idDoComprado, idDoPlanejado: null, idAnterior: "planejado",
    }); });
    expect(registrarApelidoDeProduto).toHaveBeenCalledTimes(1);

    registrarApelidoDeProduto.mockRejectedValueOnce(new Error("falha simulada no apelido"));
    await act(async () => { await result.current.alterarCorrespondencia({
      chaveDeAcesso: CHAVE, idDoComprado, idDoPlanejado: "planejado", idAnterior: null,
    }); });
    expect(result.current.compras.notas[0].correspondencias).toEqual({ [idDoComprado]: "planejado" });
    expect(avisar).toHaveBeenCalledWith("Correspondência confirmada.");
  });

  it("aprende também ao confirmar em um mês do histórico", async () => {
    const idDoItem = gerarIdDeItemDaNfce(CHAVE, 0);
    const registro: RegistroDoHistorico = {
      id: "2026-01", monthName: "janeiro de 2026", finalizedAt: 1,
      totalSpent: 12, totalProjected: 10, itemsCount: 1,
      items: [{
        id: idDoItem, name: "Arroz Marca Alfa 1 kg", qty: 1, categoryId: "outros",
        status: "bought", totalPrice: 12,
      }],
      listaUtilizada: [{ id: "planejado", name: "Arroz", qty: 2, categoryId: "outros", status: "pending" }],
      notasFiscais: [{
        chaveDeAcesso: CHAVE, quantidadeDeItens: 1, total: 12,
        listaUtilizada: [{ id: "planejado", name: "Arroz", qty: 2, categoryId: "outros", status: "pending" }],
      }],
      categoryTotals: {},
    };
    salvarCorrespondencia.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useComprasPreservadas({ ...CONTEXTO, historico: [registro] }));

    await act(async () => { await result.current.alterarCorrespondencia({
      chaveDeAcesso: CHAVE, mes: "2026-01", idDoComprado: idDoItem,
      idDoPlanejado: "planejado", idAnterior: null,
    }); });

    expect(salvarCorrespondencia).toHaveBeenCalledWith(expect.objectContaining({
      idDaSala: "SALA-1", mes: "2026-01", idDoComprado: idDoItem,
    }));
    expect(registrarApelidoDeProduto).toHaveBeenCalledWith({
      idDaSala: "SALA-1", nomeFiscal: "Arroz Marca Alfa 1 kg", nomePlanejado: "Arroz",
    });
  });

  it("não mostra o aprendizado de uma sala na conferência de outra", async () => {
    const mapa = {
      chave: {
        chaveFiscal: "chave", rotuloFiscal: "BISC CHOC 180G",
        nomePlanejado: "biscoito", confirmadoEm: 1, origem: "manual" as const,
      },
    };
    carregarApelidos.mockImplementationOnce((opcoes: OpcoesDaLeituraDeApelidos) => { opcoes.aoAtualizar(mapa); return vi.fn(); });
    const { result, rerender } = renderHook((contexto) => useComprasPreservadas(contexto), {
      initialProps: CONTEXTO,
    });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.apelidos).toEqual(mapa);

    carregarApelidos.mockReturnValueOnce(vi.fn());
    rerender({ ...CONTEXTO, idDaSala: "SALA-2" });
    expect(result.current.apelidos).toEqual({});
  });

  describe("esquecer aprendizado", () => {
    it("remove o apelido do mapa local após esquecer com sucesso", async () => {
      const mapaInicial = {
        "biscoito-choc-180g": {
          chaveFiscal: "biscoito-choc-180g", rotuloFiscal: "BISC CHOC 180G",
          nomePlanejado: "biscoito", confirmadoEm: 1, origem: "manual" as const,
        },
      };
      carregarApelidos.mockImplementationOnce((opcoes: OpcoesDaLeituraDeApelidos) => { opcoes.aoAtualizar(mapaInicial); return vi.fn(); });
      const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
      await act(async () => { await Promise.resolve(); });
      expect(result.current.apelidos).toEqual(mapaInicial);

      await act(async () => { await result.current.esquecerApelido("biscoito-choc-180g"); });

      expect(esquecerApelidoDeProduto).toHaveBeenCalledWith({
        idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g",
      });
      expect(result.current.apelidos).toEqual({});
      expect(avisar).toHaveBeenCalledWith("Aprendizado esquecido. A próxima compra volta a perguntar.", "informacao");
    });

    it("mantém o mapa local e avisa erro quando o esquecer falha", async () => {
      const mapaInicial = {
        "biscoito-choc-180g": {
          chaveFiscal: "biscoito-choc-180g", rotuloFiscal: "BISC CHOC 180G",
          nomePlanejado: "biscoito", confirmadoEm: 1, origem: "manual" as const,
        },
      };
      carregarApelidos.mockImplementationOnce((opcoes: OpcoesDaLeituraDeApelidos) => { opcoes.aoAtualizar(mapaInicial); return vi.fn(); });
      const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
      await act(async () => { await Promise.resolve(); });

      esquecerApelidoDeProduto.mockRejectedValueOnce(new Error("falha simulada"));

      await act(async () => { await result.current.esquecerApelido("biscoito-choc-180g"); });

      expect(result.current.apelidos).toEqual(mapaInicial);
      expect(avisar).toHaveBeenCalledWith("Não foi possível esquecer este aprendizado.", "erro");
      expect(registrarDegradacao).toHaveBeenCalledWith(expect.objectContaining({ modulo: "ApelidosDeProduto", chave: "esquecer-apelido" }));
    });

    it("preserva a nota, a confirmação e os valores financeiros ao esquecer", async () => {
      consultar.mockResolvedValueOnce({
        kind: "success", accessKey: CHAVE, totalValue: 12,
        items: [{ name: "Arroz Marca Alfa 1 kg", qty: .75, categoryId: "outros", price: 16, totalPrice: 12 }],
      });
      const { result } = renderHook(() => useComprasPreservadas(CONTEXTO));
      act(() => result.current.receberLeitura(DADOS));
      await act(async () => { await result.current.processarLeitura(true); });
      const idDoComprado = result.current.compras.notas[0].itens[0].id;
      await act(async () => { await result.current.alterarCorrespondencia({
        chaveDeAcesso: CHAVE, idDoComprado, idDoPlanejado: "planejado", idAnterior: null,
      }); });
      const comprasAntes = JSON.stringify(result.current.compras);
      const itensAntes = JSON.stringify(ITENS);
      await act(async () => { await result.current.esquecerApelido("chave"); });
      expect(result.current.apelidos).toEqual({});
      expect(JSON.stringify(result.current.compras)).toBe(comprasAntes);
      expect(JSON.stringify(ITENS)).toBe(itensAntes);
      expect(result.current.compras.notas[0].correspondencias).toEqual({ [idDoComprado]: "planejado" });
      expect(salvarCorrespondencia).not.toHaveBeenCalled();
      expect(salvar).not.toHaveBeenCalled();
    });

    it("trava ações concorrentes e ignora o retorno da remoção após trocar de sala", async () => {
      const apelido = { chaveFiscal: "chave", rotuloFiscal: "Arroz", nomePlanejado: "Arroz", confirmadoEm: 1, origem: "manual" as const };
      carregarApelidos.mockImplementation((opcoes: OpcoesDaLeituraDeApelidos) => { opcoes.aoAtualizar({ chave: apelido }); return vi.fn(); });
      let concluirRemocao: () => void = () => { throw new Error("A remoção não foi iniciada."); };
      esquecerApelidoDeProduto.mockReturnValueOnce(new Promise<void>((resolver) => { concluirRemocao = resolver; }));
      const { result, rerender } = renderHook((contexto) => useComprasPreservadas(contexto), { initialProps: CONTEXTO });
      await act(async () => { await Promise.resolve(); });
      let remocao: Promise<void> = Promise.resolve();
      act(() => { remocao = result.current.esquecerApelido("chave"); });
      expect(result.current.ocupado).toBe(true);
      await act(async () => { await result.current.esquecerApelido("chave"); });
      expect(esquecerApelidoDeProduto).toHaveBeenCalledTimes(1);
      rerender({ ...CONTEXTO, idDaSala: "SALA-2" });
      await act(async () => { await Promise.resolve(); });
      await act(async () => { concluirRemocao(); await remocao; });
      expect(result.current.apelidos).toEqual({ chave: apelido });
      expect(avisar).not.toHaveBeenCalled();
      expect(result.current.ocupado).toBe(false);
    });

    it("não faz nada se não há idDaSala", async () => {
      const { result } = renderHook(() => useComprasPreservadas({ ...CONTEXTO, idDaSala: null }));
      await act(async () => { await result.current.esquecerApelido("biscoito-choc-180g"); });
      expect(esquecerApelidoDeProduto).not.toHaveBeenCalled();
    });
  });
});
