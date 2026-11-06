import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ScannerDeNfce } from "@/componentes/ScannerDeNfce/ScannerDeNfce";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CHAVE_44 = `35${"1".repeat(42)}`;
const URL_VALIDA = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${CHAVE_44}`;

it('permite solicitar câmera na própria aplicação publicada', () => {
  const deployment = JSON.parse(readFileSync(resolve('vercel.json'), 'utf8')) as {
    headers: Array<{ headers: Array<{ key: string; value: string }> }>;
  };
  const policy = deployment.headers.flatMap((entry) => entry.headers)
    .find((header) => header.key === 'Permissions-Policy');
  expect(policy?.value).toContain('camera=(self)');
  expect(policy?.value).toContain('microphone=()');
  expect(policy?.value).toContain('geolocation=()');
});

it('permite a conexão reCAPTCHA necessária ao App Check na política da página', () => {
  const document = readFileSync(resolve('index.html'), 'utf8');
  const connectionPolicy = document.match(/connect-src ([^;]+)/)?.[1];
  expect(connectionPolicy).toContain('https://www.google.com/recaptcha/');
});

beforeEach(() => {
  // jsdom não tem getUserMedia: com o modal aberto o scanner cai no estado
  // "error" — suficiente para os testes do caminho manual.
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ScannerDeNfce (caminho manual)", () => {
  it("despacha os dados validados da nota pela URL digitada", async () => {
    const onScan = vi.fn<(dados: DadosDaNfce) => void>();
    const onOpenChange = vi.fn<(aberto: boolean) => void>();

    render(<ScannerDeNfce open onOpenChange={onOpenChange} onScan={onScan} />);

    await screen.findByText(/Escanear NFC-e/);

    fireEvent.click(screen.getByRole("button", { name: /Digitar URL manualmente/ }));
    fireEvent.change(screen.getByPlaceholderText("Cole a URL da NFC-e aqui"), {
      target: { value: URL_VALIDA },
    });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    await waitFor(() => expect(onScan).toHaveBeenCalledTimes(1));

    const dados = onScan.mock.calls[0][0];
    expect(dados.accessKey).toBe(CHAVE_44);
    expect(dados.state).toBe("SP");
    expect(dados.stateName).toBe("São Paulo");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("recusa URL fora da SEFAZ e mostra o motivo sem despachar nada", async () => {
    const onScan = vi.fn<(dados: DadosDaNfce) => void>();
    const onOpenChange = vi.fn<(aberto: boolean) => void>();

    render(<ScannerDeNfce open onOpenChange={onOpenChange} onScan={onScan} />);

    await screen.findByText(/Escanear NFC-e/);

    fireEvent.click(screen.getByRole("button", { name: /Digitar URL manualmente/ }));
    fireEvent.change(screen.getByPlaceholderText("Cole a URL da NFC-e aqui"), {
      target: { value: "https://evil.com/nota" },
    });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    expect(onScan).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(await screen.findByText(/não é de uma NFC-e/)).toBeInTheDocument();
  });

  it("recusa URL sem a chave de acesso de 44 dígitos", async () => {
    const onScan = vi.fn<(dados: DadosDaNfce) => void>();
    const onOpenChange = vi.fn<(aberto: boolean) => void>();

    render(<ScannerDeNfce open onOpenChange={onOpenChange} onScan={onScan} />);

    await screen.findByText(/Escanear NFC-e/);

    fireEvent.click(screen.getByRole("button", { name: /Digitar URL manualmente/ }));
    fireEvent.change(screen.getByPlaceholderText("Cole a URL da NFC-e aqui"), {
      target: { value: "https://www.nfce.fazenda.sp.gov.br/qrcode?p=12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    expect(onScan).not.toHaveBeenCalled();
    expect(await screen.findByText(/Chave de acesso inválida/)).toBeInTheDocument();
  });
});
