import { deleteApp, initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver, connectAuthEmulator, deleteUser, getAdditionalUserInfo, GoogleAuthProvider,
  initializeAuth, inMemoryPersistence, linkWithPopup, signInWithPopup, updateCurrentUser, type Auth,
} from "firebase/auth";
import { auth } from "@/biblioteca/firebase";
import { ErroDeAplicacao, ErroDePersistencia, ErroDeRede, ErroDeValidacao } from "@/servicos/erros/erros";
import { verificarPerfilProvisorioVazio } from "@/servicos/persistencia/perfilParaRecuperacao";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

type ResultadoDaRecuperacao = { tipo: "cancelada" } | { tipo: "recuperado"; uid: string };
const MENSAGEM_DE_REDE = "Conecte-se à internet para continuar com o Google.";

function exigirSessao(): Auth {
  if (!navigator.onLine) throw new ErroDeRede(MENSAGEM_DE_REDE);
  if (!auth?.currentUser) throw new ErroDePersistencia("Aguarde o VapoList conectar e tente novamente.");
  return auth;
}

function criarProvedorGoogle(): GoogleAuthProvider {
  const provedor = new GoogleAuthProvider();
  provedor.setCustomParameters({ prompt: "select_account" });
  return provedor;
}

function traduzirFalhaDoGoogle(erro: unknown): "cancelada" {
  if (erro instanceof ErroDeAplicacao) throw erro;
  const codigo = erro instanceof Error && "code" in erro ? erro.code : undefined;
  switch (codigo) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return "cancelada";
    case "auth/credential-already-in-use":
    case "auth/account-exists-with-different-credential":
    case "auth/email-already-in-use":
      throw new ErroDeValidacao("Esta conta Google já está associada a outro perfil. Escolha outra conta.", erro);
    case "auth/popup-blocked":
    case "auth/operation-not-supported-in-this-environment":
      throw new ErroDeValidacao("Abra o VapoList no navegador e permita a janela do Google para continuar.", erro);
    case "auth/network-request-failed":
    case "unavailable":
      throw new ErroDeRede(MENSAGEM_DE_REDE, erro);
    case "auth/operation-not-allowed":
    case "auth/unauthorized-domain":
      throw new ErroDePersistencia("O acesso com Google ainda não está habilitado neste endereço.", erro);
    default:
      throw new ErroDePersistencia("Não foi possível concluir o acesso com Google. Tente novamente.", erro);
  }
}

export async function protegerPerfilComGoogle(): Promise<"protegido" | "cancelada"> {
  const sessao = exigirSessao();
  const pessoa = sessao.currentUser;
  if (!pessoa) throw new ErroDePersistencia("Aguarde o VapoList conectar e tente novamente.");
  if (pessoa.providerData.some((provedor) => provedor.providerId === GoogleAuthProvider.PROVIDER_ID)) return "protegido";
  try {
    await linkWithPopup(pessoa, criarProvedorGoogle());
    return "protegido";
  } catch (erro) {
    return traduzirFalhaDoGoogle(erro);
  }
}

async function validarContaJaVinculada(resultado: Awaited<ReturnType<typeof signInWithPopup>>): Promise<void> {
  const dadosAdicionais = getAdditionalUserInfo(resultado);
  if (dadosAdicionais?.isNewUser) {
    await deleteUser(resultado.user);
    throw new ErroDeValidacao("Esta conta Google ainda não protege um perfil do VapoList. Escolha a conta vinculada no aparelho antigo.");
  }
  if (dadosAdicionais?.isNewUser !== false) throw new ErroDePersistencia("Não foi possível confirmar o perfil desta conta Google.");
}

export async function recuperarPerfilComGoogle(): Promise<ResultadoDaRecuperacao> {
  const principal = exigirSessao();
  const anterior = principal.currentUser;
  if (!anterior?.isAnonymous) throw new ErroDeValidacao("Este navegador já está conectado a um perfil protegido.");

  // O Google pode criar uma conta na primeira entrada. Ela fica isolada até confirmar que é uma recuperação.
  const aplicativo = initializeApp(principal.app.options, `recuperacao-${crypto.randomUUID()}`);
  try {
    const temporaria = initializeAuth(aplicativo, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
    if (principal.emulatorConfig) {
      const { protocol, host, port } = principal.emulatorConfig;
      connectAuthEmulator(temporaria, `${protocol}://${host}${port ? `:${port}` : ""}`, { disableWarnings: true });
    }
    const resultado = await signInWithPopup(temporaria, criarProvedorGoogle());
    await validarContaJaVinculada(resultado);
    await verificarPerfilProvisorioVazio(anterior.uid);
    if (principal.currentUser?.uid !== anterior.uid) {
      throw new ErroDeValidacao("A sessão mudou durante a recuperação. Tente novamente.");
    }
    await updateCurrentUser(principal, resultado.user);
    return { tipo: "recuperado", uid: resultado.user.uid };
  } catch (erro) {
    return { tipo: traduzirFalhaDoGoogle(erro) };
  } finally {
    try {
      await deleteApp(aplicativo);
    } catch (erro) {
      registrarDegradacao({ modulo: "RecuperacaoDoPerfil", mensagem: "Falha ao encerrar a sessão temporária.", causa: erro });
    }
  }
}
