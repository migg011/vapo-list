import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usarFirebaseDaTransferencia } from "../../../../api/_firebaseDaTransferencia";

const { fornecerToken } = vi.hoisted(() => ({
  fornecerToken: vi.fn<() => Promise<string>>(),
}));

vi.mock("google-auth-library", () => ({
  IdentityPoolClient: class {
    constructor(opcoes: { subject_token_supplier: { getSubjectToken: () => Promise<string> } }) {
      fornecerToken.mockImplementation(opcoes.subject_token_supplier.getSubjectToken);
    }
  },
  GoogleAuth: class {},
}));

vi.mock("@google-cloud/firestore", () => ({ Firestore: class {} }));
vi.mock("firebase-admin/app", () => ({ initializeApp: vi.fn(() => ({})) }));
vi.mock("firebase-admin/firestore", () => ({}));

describe("identidade federada da transferência", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("FIREBASE_ADMIN_PROJECT_ID", "vapolist-teste");
    vi.stubEnv("FIREBASE_ADMIN_SERVICE_ACCOUNT", "transferencia@vapolist-teste.iam.gserviceaccount.com");
    vi.stubEnv("FIREBASE_WIF_AUDIENCE", "//iam.googleapis.com/provedor-de-teste");
    vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
    vi.stubEnv("FIRESTORE_EMULATOR_HOST", undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("exige o token da execução em produção", () => {
    const executar = vi.fn();
    expect(() => usarFirebaseDaTransferencia(false, undefined, executar)).toThrow(/indisponível/);
    expect(executar).not.toHaveBeenCalled();
  });

  it("recusa autenticação federada fora de produção", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const executar = vi.fn();
    expect(() => usarFirebaseDaTransferencia(false, "token-de-teste", executar)).toThrow(/indisponível/);
    expect(executar).not.toHaveBeenCalled();
  });

  it("fornece o token da requisição correspondente em execuções simultâneas", async () => {
    const primeira = usarFirebaseDaTransferencia(false, "primeiro-token", async () => {
      await Promise.resolve();
      return fornecerToken();
    });
    const segunda = usarFirebaseDaTransferencia(false, "segundo-token", async () => fornecerToken());
    await expect(Promise.all([primeira, segunda])).resolves.toEqual(["primeiro-token", "segundo-token"]);
  });
});
