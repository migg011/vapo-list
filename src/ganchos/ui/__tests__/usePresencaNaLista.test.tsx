import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { publicarPresenca, retirarPresenca } from "@/servicos/persistencia/presencaNaLista";
import { INTERVALO_DO_SINAL_MS } from "@/servicos/salas/presencaNaLista";
import { usePresencaNaLista } from "../usePresencaNaLista";

vi.mock("@/servicos/persistencia/presencaNaLista", () => ({
  publicarPresenca: vi.fn(),
  retirarPresenca: vi.fn(),
}));

let visibilidade: DocumentVisibilityState;
let emFoco: boolean;
let raiz: HTMLDivElement;
const publicar = vi.mocked(publicarPresenca);
const retirar = vi.mocked(retirarPresenca);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  visibilidade = "visible";
  emFoco = true;
  raiz = document.createElement("div");
  raiz.id = "root";
  document.body.append(raiz);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibilidade);
  vi.spyOn(document, "hasFocus").mockImplementation(() => emFoco);
  publicar.mockImplementation(async (_sessao, continuaAtiva) => continuaAtiva());
  retirar.mockResolvedValue(undefined);
});

afterEach(() => {
  raiz.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("renova em primeiro plano e retira ao desfocar, ocultar, abrir modal ou suspender a página", async () => {
  const resultado = renderHook(() => usePresencaNaLista("SALA-1", "pessoa", true));
  await act(async () => {});
  expect(publicar).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALO_DO_SINAL_MS); });
  expect(publicar).toHaveBeenCalledTimes(2);

  await act(async () => {
    emFoco = false;
    window.dispatchEvent(new Event("blur"));
    await vi.advanceTimersByTimeAsync(INTERVALO_DO_SINAL_MS);
  });
  expect(retirar).toHaveBeenCalledTimes(1);
  expect(publicar).toHaveBeenCalledTimes(2);

  await act(async () => {
    emFoco = true;
    window.dispatchEvent(new Event("focus"));
  });
  expect(publicar).toHaveBeenCalledTimes(3);
  await act(async () => { raiz.setAttribute("aria-hidden", "true"); });
  expect(retirar).toHaveBeenCalledTimes(2);

  await act(async () => {
    visibilidade = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    raiz.removeAttribute("aria-hidden");
  });
  expect(publicar).toHaveBeenCalledTimes(3);
  await act(async () => {
    visibilidade = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(publicar).toHaveBeenCalledTimes(4);
  await act(async () => { window.dispatchEvent(new Event("pagehide")); });
  expect(retirar).toHaveBeenCalledTimes(3);
  resultado.unmount();
});

it("retira o sinal antigo que termina de gravar depois da troca de sala sem apagar a nova presença", async () => {
  let concluirPublicacao: ((confirmada: boolean) => void) | undefined;
  publicar.mockImplementationOnce(() => new Promise((resolver) => { concluirPublicacao = resolver; }));
  const resultado = renderHook((sala) => usePresencaNaLista(sala, "pessoa", true), { initialProps: "SALA-1" });
  await act(async () => { resultado.rerender("SALA-2"); });
  expect(publicar.mock.calls[1][0].idDaSala).toBe("SALA-2");
  expect(publicar.mock.calls[0][1]()).toBe(false);

  await act(async () => concluirPublicacao?.(true));
  expect(retirar).toHaveBeenCalledExactlyOnceWith(publicar.mock.calls[0][0]);
  resultado.unmount();
});
