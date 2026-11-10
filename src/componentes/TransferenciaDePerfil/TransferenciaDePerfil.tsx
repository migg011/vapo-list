import { useState } from "react";
import { ErroDeAplicacao } from "@/servicos/erros/erros";
import {
  cancelarTransferencia, confirmarTransferencia, gerarCodigoDeTransferencia,
  normalizarCodigoDeTransferencia, solicitarTransferencia,
} from "@/servicos/salas/transferenciaDePerfil";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import estilos from "./TransferenciaDePerfil.module.css";

function usePedidoDeTransferencia() {
  const [ocupada, definirOcupada] = useState(false);
  const [mensagem, definirMensagem] = useState("");
  async function executar(acao: () => Promise<void>): Promise<void> {
    if (ocupada) return;
    definirOcupada(true);
    definirMensagem("");
    try {
      await acao();
    } catch (erro) {
      registrarDegradacao({ modulo: "TransferenciaDePerfil", mensagem: "Falha em pedido de transferência.", causa: erro });
      definirMensagem(erro instanceof ErroDeAplicacao ? erro.message : "Não foi possível transferir o perfil.");
    } finally {
      definirOcupada(false);
    }
  }
  return { executar, ocupada, mensagem };
}

export function TransferirPerfilParaOutroAparelho() {
  const [codigo, definirCodigo] = useState("");
  const [prova, definirProva] = useState("");
  const [aprovada, definirAprovada] = useState(false);
  const pedido = usePedidoDeTransferencia();

  async function gerar(): Promise<void> {
    definirCodigo(await gerarCodigoDeTransferencia());
    definirProva("");
    definirAprovada(false);
  }

  return (
    <details className={estilos.painel}>
      <summary className="cursor-pointer text-sm font-semibold">Transferir perfil para outro aparelho</summary>
      <p className="text-sm text-muted-foreground">Use os dois aparelhos em mãos. O código vale por cinco minutos e só pode ser usado uma vez.</p>
      <button type="button" className={estilos.botao} disabled={pedido.ocupada}
        onClick={() => void pedido.executar(gerar)}>
        {codigo ? "Gerar novo código" : "Gerar código"}
      </button>
      {codigo && (
        <>
          <output className={estilos.codigo} aria-label="Código de transferência">{codigo.match(/.{4}/g)?.join(" ")}</output>
          {aprovada ? (
            <p role="status" className="text-sm">Autorizado. Conclua a transferência no novo aparelho.</p>
          ) : (
            <form onSubmit={(evento) => {
              evento.preventDefault();
              void pedido.executar(async () => {
                await confirmarTransferencia(codigo, prova);
                definirAprovada(true);
              });
            }}>
              <label className="block text-sm" htmlFor="prova-da-transferencia">Número mostrado no novo aparelho</label>
              <input id="prova-da-transferencia" className={estilos.campo} value={prova} maxLength={6} inputMode="numeric"
                disabled={pedido.ocupada} onChange={(evento) => definirProva(evento.target.value)} />
              <button type="submit" className={estilos.botao} disabled={pedido.ocupada || !/^\d{6}$/.test(prova)}>
                Autorizar novo aparelho
              </button>
            </form>
          )}
          <button type="button" className={estilos.botao} disabled={pedido.ocupada} onClick={() => void pedido.executar(async () => {
            await cancelarTransferencia(codigo);
            definirCodigo("");
            definirAprovada(false);
          })}>Cancelar transferência</button>
        </>
      )}
      {pedido.mensagem && <p role="alert" className="text-sm">{pedido.mensagem}</p>}
    </details>
  );
}

interface PropsDaTransferenciaRecebida {
  recuperando: boolean;
  aoConcluir: (codigo: string) => Promise<void>;
}

export function ReceberPerfilDeOutroAparelho({ recuperando, aoConcluir }: PropsDaTransferenciaRecebida) {
  const [codigo, definirCodigo] = useState("");
  const [solicitacao, definirSolicitacao] = useState<Awaited<ReturnType<typeof solicitarTransferencia>>>();
  const pedido = usePedidoDeTransferencia();
  const normalizado = normalizarCodigoDeTransferencia(codigo);

  return (
    <details className={estilos.painel}>
      <summary className="cursor-pointer text-sm font-semibold">Receber perfil por código</summary>
      <form onSubmit={(evento) => {
        evento.preventDefault();
        if (solicitacao || !/^[a-f0-9]{24}$/.test(normalizado)) return;
        void pedido.executar(async () => definirSolicitacao(await solicitarTransferencia(normalizado)));
      }}>
        <label className="block text-sm" htmlFor="codigo-de-transferencia">Código do aparelho antigo</label>
        <input id="codigo-de-transferencia" className={estilos.campo} autoCapitalize="none" autoComplete="off" maxLength={40}
          disabled={pedido.ocupada || recuperando} value={codigo}
          onChange={(evento) => { definirCodigo(evento.target.value); definirSolicitacao(undefined); }} />
        {solicitacao ? (
          <>
            {solicitacao.tipo === "aguardando" ? (
              <>
                <p className="text-sm">Digite este número no aparelho antigo e confirme lá.</p>
                <output className={estilos.codigo} aria-label="Número no novo aparelho">{solicitacao.prova}</output>
              </>
            ) : <p className="text-sm">O aparelho antigo já autorizou a transferência.</p>}
            <button type="button" className={estilos.botao} disabled={recuperando} onClick={() => void aoConcluir(normalizado)}>
              Concluir transferência
            </button>
          </>
        ) : (
          <button type="submit" className={estilos.botao} disabled={pedido.ocupada || recuperando || !/^[a-f0-9]{24}$/.test(normalizado)}>
            Solicitar transferência
          </button>
        )}
      </form>
      {pedido.mensagem && <p role="alert" className="text-sm">{pedido.mensagem}</p>}
    </details>
  );
}
