import { beforeEach, expect, it, vi } from "vitest";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import { protegerPerfilComGoogle, recuperarPerfilComGoogle } from "../recuperacaoDoPerfil";

const simulacao = vi.hoisted(() => ({
  sessao: { app: { options: {} }, currentUser: { uid: "provisorio", isAnonymous: true, providerData: [] }, emulatorConfig: null },
  abrir: vi.fn(), vincular: vi.fn(), atualizar: vi.fn(), excluir: vi.fn(), encerrar: vi.fn(),
  consultarDados: vi.fn(), verificarPerfil: vi.fn(),
}));

vi.mock("@/biblioteca/firebase", () => ({ auth: simulacao.sessao }));
vi.mock("@/servicos/persistencia/perfilParaRecuperacao", () => ({ verificarPerfilProvisorioVazio: simulacao.verificarPerfil }));
vi.mock("firebase/app", () => ({ initializeApp: vi.fn(), deleteApp: simulacao.encerrar }));
vi.mock("firebase/auth", () => ({
  browserPopupRedirectResolver: {}, inMemoryPersistence: {}, connectAuthEmulator: vi.fn(), initializeAuth: vi.fn(),
  GoogleAuthProvider: class {
    static PROVIDER_ID = "google.com";
    setCustomParameters = vi.fn();
  },
  signInWithPopup: simulacao.abrir, linkWithPopup: simulacao.vincular, updateCurrentUser: simulacao.atualizar,
  deleteUser: simulacao.excluir, getAdditionalUserInfo: simulacao.consultarDados,
}));

const USUARIO_EXISTENTE = { uid: "perfil-original" };

beforeEach(() => {
  vi.resetAllMocks();
  simulacao.abrir.mockResolvedValue({ user: USUARIO_EXISTENTE });
  simulacao.consultarDados.mockReturnValue({ isNewUser: false });
});

it("protege a sessão atual com Google sem substituir seu UID", async () => {
  await expect(protegerPerfilComGoogle()).resolves.toBe("protegido");
  expect(simulacao.vincular).toHaveBeenCalledWith(simulacao.sessao.currentUser, expect.any(Object));
  expect(simulacao.atualizar).not.toHaveBeenCalled();
});

it("mantém a sessão atual quando a conta Google já pertence a outro perfil", async () => {
  simulacao.vincular.mockRejectedValueOnce(Object.assign(new Error(), { code: "auth/credential-already-in-use" }));
  await expect(protegerPerfilComGoogle()).rejects.toThrow("já está associada a outro perfil");
  expect(simulacao.atualizar).not.toHaveBeenCalled();
  expect(simulacao.excluir).not.toHaveBeenCalled();
});

it("recupera o perfil existente no lugar da sessão provisória vazia", async () => {
  await expect(recuperarPerfilComGoogle()).resolves.toEqual({ tipo: "recuperado", uid: "perfil-original" });
  expect(simulacao.verificarPerfil).toHaveBeenCalledWith("provisorio");
  expect(simulacao.atualizar).toHaveBeenCalledWith(simulacao.sessao, USUARIO_EXISTENTE);
  expect(simulacao.excluir).not.toHaveBeenCalled();
  expect(simulacao.encerrar).toHaveBeenCalledOnce();
});

it("descarta a conta criada pelo Google por engano e preserva a sessão provisória", async () => {
  simulacao.consultarDados.mockReturnValueOnce({ isNewUser: true });
  await expect(recuperarPerfilComGoogle()).rejects.toThrow("ainda não protege um perfil");
  expect(simulacao.excluir).toHaveBeenCalledWith(USUARIO_EXISTENTE);
  expect(simulacao.atualizar).not.toHaveBeenCalled();
});

it("preserva a sessão que já tem dados e encerra a autenticação temporária", async () => {
  simulacao.verificarPerfil.mockRejectedValueOnce(new ErroDeValidacao("Este aparelho já tem um perfil com dados."));
  await expect(recuperarPerfilComGoogle()).rejects.toThrow("já tem um perfil com dados");
  expect(simulacao.atualizar).not.toHaveBeenCalled();
  expect(simulacao.excluir).not.toHaveBeenCalled();
  expect(simulacao.encerrar).toHaveBeenCalledOnce();
});

it("deixa a sessão original ativa se a janela do Google for fechada", async () => {
  simulacao.abrir.mockRejectedValueOnce(Object.assign(new Error(), { code: "auth/popup-closed-by-user" }));
  await expect(recuperarPerfilComGoogle()).resolves.toEqual({ tipo: "cancelada" });
  expect(simulacao.atualizar).not.toHaveBeenCalled();
  expect(simulacao.encerrar).toHaveBeenCalledOnce();
});
