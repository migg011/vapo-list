import {
  montarTextoDoRotuloHonestidade,
  type DadosDoRotuloHonestidade,
} from "@/constantes/rotulosHonestidade";
import estilos from "./RotuloHonestidade.module.css";

export type PropsDoRotuloHonestidade = DadosDoRotuloHonestidade;

/**
 * Rótulo obrigatório de toda estimativa (US-20).
 *
 * Componente puro: props → texto. Diz quantas observações sustentam o número, o
 * escopo e a data da mais recente — o usuário sabe o quanto confiar.
 */
export function RotuloHonestidade(props: PropsDoRotuloHonestidade) {
  const texto = montarTextoDoRotuloHonestidade(props);
  return (
    <span className={estilos.rotulo} aria-label={texto} title={texto}>
      {texto}
    </span>
  );
}

export default RotuloHonestidade;
