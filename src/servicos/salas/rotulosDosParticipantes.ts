interface PessoaParaExibicao {
  id: string;
  apelido: string;
  nomeFixo?: string;
}

export function identificarApelidosRepetidos(pessoas: readonly PessoaParaExibicao[]): Map<string, string> {
  const grupos = new Map<string, PessoaParaExibicao[]>();
  for (const pessoa of pessoas) {
    const chave = pessoa.apelido.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
    const grupo = grupos.get(chave) ?? [];
    grupo.push(pessoa);
    grupos.set(chave, grupo);
  }
  const identificadores = new Map<string, string>();
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue;
    const semNome = grupo.filter((pessoa) => !pessoa.nomeFixo);
    for (const pessoa of grupo) {
      let tamanho = 6;
      while (tamanho < pessoa.id.length && semNome.some((outra) =>
        outra.id !== pessoa.id && outra.id.slice(0, tamanho) === pessoa.id.slice(0, tamanho))) {
        tamanho++;
      }
      identificadores.set(pessoa.id, pessoa.nomeFixo ? `@${pessoa.nomeFixo}` : `#${pessoa.id.slice(0, tamanho)}`);
    }
  }
  return identificadores;
}
