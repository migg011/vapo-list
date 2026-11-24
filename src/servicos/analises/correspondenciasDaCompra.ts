import type { CorrespondenciasDaCompra, ItemDoHistorico } from "@/tipos";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import { compararPlanejadoComComprado } from "./compararPlanejadoComComprado";

export interface AlteracaoDeCorrespondencia {
  idDoComprado: string;
  idDoPlanejado: string | null;
  idAnterior: string | null;
}

export interface PedidoDeCorrespondencia extends AlteracaoDeCorrespondencia {
  chaveDeAcesso: string;
  mes?: string;
}

interface ContextoDaCorrespondencia {
  planejados: readonly ItemDoHistorico[];
  comprados: readonly ItemDoHistorico[];
  correspondencias?: Readonly<CorrespondenciasDaCompra>;
}

export function atualizarCorrespondenciasDaCompra(
  contexto: ContextoDaCorrespondencia, alteracao: AlteracaoDeCorrespondencia,
): CorrespondenciasDaCompra {
  const { idDoComprado, idDoPlanejado, idAnterior } = alteracao;
  const atuais = contexto.correspondencias ?? {};
  const atual = Object.prototype.hasOwnProperty.call(atuais, idDoComprado) ? atuais[idDoComprado] : null;
  if (atual !== idAnterior) {
    throw new ErroDeValidacao("Esta correspondência mudou em outra sessão. Confira a nota novamente.");
  }
  if (!contexto.comprados.some((item) => item.id === idDoComprado)) {
    throw new ErroDeValidacao("O produto não pertence a esta nota.");
  }
  if (idDoPlanejado === null) {
    return Object.fromEntries(Object.entries(atuais).filter(([id]) => id !== idDoComprado));
  }
  const linha = compararPlanejadoComComprado(contextoSemCorrespondencias(contexto)).linhas
    .find((candidata) => candidata.comprado.id === idDoComprado);
  if (linha?.situacao !== "conferir" || !linha.planejados.some((item) => item.id === idDoPlanejado)) {
    throw new ErroDeValidacao("Escolha um dos itens sugeridos em A conferir.");
  }
  return { ...atuais, [idDoComprado]: idDoPlanejado };
}

function contextoSemCorrespondencias(contexto: ContextoDaCorrespondencia): ContextoDaCorrespondencia {
  return { planejados: contexto.planejados, comprados: contexto.comprados };
}
