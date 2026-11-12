import { readFileSync } from 'node:fs';
import { test as testar, expect as esperar, type Page as Pagina } from '@playwright/test';

async function iniciar(pagina: Pagina, nome = 'Pessoa de teste'): Promise<void> {
  await pagina.goto('/');
  await pagina.getByPlaceholder('Ex: Miguel, Maria...').fill(nome);
  await pagina.getByRole('button', { name: 'Começar', exact: true }).click();
  await pagina.getByRole('button', { name: 'Criar nova lista', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Abrir menu', exact: true })).toBeVisible();
}

async function abrirMenu(pagina: Pagina): Promise<void> {
  await pagina.getByRole('button', { name: /^(Abrir menu|Voltar ao menu)$/ }).click();
  await esperar(pagina.getByRole('heading', { name: 'Menu', exact: true })).toBeVisible();
}

async function lerCodigo(pagina: Pagina): Promise<string> {
  await abrirMenu(pagina);
  const codigo = await pagina.getByTitle('Copiar código', { exact: true }).innerText();
  await pagina.keyboard.press('Escape');
  return codigo.trim();
}

async function abrirDialogoDeSala(pagina: Pagina): Promise<void> {
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Nova sala ou entrar', exact: true }).click();
  await esperar(pagina.getByRole('dialog', { name: 'Nova sala ou entrar' })).toBeVisible();
}

async function adicionarItem(pagina: Pagina, nome: string): Promise<void> {
  await pagina.getByRole('textbox', { name: 'Nome do item', exact: true }).fill(nome);
  await pagina.getByRole('button', { name: 'Adicionar item', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: `Editar ${nome}`, exact: true })).toBeVisible();
}

async function abrirFechamento(pagina: Pagina): Promise<void> {
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Fechar Mês', exact: true }).click();
  await pagina.getByRole('button', { name: 'Finalizar Mês Atual', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Fechamento de Mês', exact: true })).toBeVisible();
}

async function abrirParticipantes(pagina: Pagina): Promise<void> {
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Participantes', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Participantes', exact: true })).toBeVisible();
}

testar('abre o menu à esquerda a partir do botão à esquerda do título', async ({ page: pagina }) => {
  await iniciar(pagina);
  const botao = pagina.getByRole('button', { name: 'Abrir menu', exact: true });
  const titulo = pagina.getByRole('heading', { name: 'VapoList', exact: true });
  const posicaoDoBotao = await botao.boundingBox();
  const posicaoDoTitulo = await titulo.boundingBox();
  esperar(posicaoDoBotao?.x).toBeLessThan(posicaoDoTitulo?.x ?? 0);
  await botao.click();
  const menu = pagina.getByRole('dialog', { name: 'Menu', exact: true });
  await esperar(menu).toBeVisible();
  await esperar.poll(async () => (await menu.boundingBox())?.x).toBeCloseTo(0);
});

testar('conexão pendente mostra recuperação e permite fechar a sala mantendo o acesso e os itens', async ({ page: origem, browser: navegador }) => {
  testar.setTimeout(70_000);
  await iniciar(origem);
  await adicionarItem(origem, 'Arroz');
  await esperar(origem.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  const sala = await lerCodigo(origem);
  const estado = await origem.context().storageState({ indexedDB: true });
  const dominiosComBancos: Array<(typeof estado.origins)[number] & {
    indexedDB?: Array<{ name: string }>;
  }> = estado.origins;
  for (const dominio of dominiosComBancos) {
    dominio.indexedDB = dominio.indexedDB?.filter((banco) => !banco.name.startsWith('firestore/'));
  }
  const contexto = await navegador.newContext({ storageState: estado });
  try {
    await contexto.route('http://127.0.0.1:8080/**', (pedido) => pedido.abort());
    const pagina = await contexto.newPage();
    await pagina.goto('http://127.0.0.1:8081/');
    await esperar(pagina.getByText('A conexão está demorando e a lista ainda não pôde ser carregada.')).toBeVisible({ timeout: 25_000 });
    await pagina.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
    await esperar(pagina.getByText('A conexão está demorando e a lista ainda não pôde ser carregada.')).not.toBeVisible();
    await abrirMenu(pagina);
    await pagina.getByRole('button', { name: 'Sair da sala', exact: true }).click();
    await esperar(pagina.getByRole('button', { name: sala, exact: true })).toBeVisible();
    await contexto.unrouteAll();
    await pagina.getByRole('button', { name: sala, exact: true }).click();
    await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
  } finally {
    await contexto.close();
  }
});

testar('transfere por código entre aparelhos após confirmação e preserva o dono da lista', async ({ page: origem, browser: navegador }) => {
  testar.setTimeout(90_000);
  await iniciar(origem, 'Ana');
  const sala = await lerCodigo(origem);
  await adicionarItem(origem, 'Arroz');
  await esperar(origem.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  await abrirParticipantes(origem);
  await origem.getByText('Meu perfil', { exact: true }).click();
  await origem.getByRole('textbox', { name: 'Nome fixo', exact: true }).fill('ana_transferencia');
  await origem.getByRole('textbox', { name: 'Apelido', exact: true }).fill('Aninha');
  await origem.getByRole('checkbox', { name: /Confirmo que/ }).check();
  await origem.getByRole('button', { name: 'Reservar nome fixo', exact: true }).click();
  await esperar(origem.getByText(/Próxima troca em/)).toBeVisible();
  await origem.getByText('Transferir perfil para outro aparelho', { exact: true }).click();
  await origem.getByRole('button', { name: 'Gerar código', exact: true }).click();
  const codigo = await origem.getByLabel('Código de transferência', { exact: true }).innerText();

  const novoContexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const novo = await novoContexto.newPage();
    await novo.goto('/');
    await novo.getByText('Receber perfil por código', { exact: true }).click();
    await novo.getByRole('textbox', { name: 'Código do aparelho antigo', exact: true }).fill(codigo);
    await novo.getByRole('button', { name: 'Solicitar transferência', exact: true }).click();
    const prova = await novo.getByLabel('Número no novo aparelho', { exact: true }).innerText();
    await novo.getByRole('button', { name: 'Concluir transferência', exact: true }).click();
    await esperar(novo.getByText(/Confirme o número no aparelho antigo/)).toBeVisible();

    const confirmar = origem.getByRole('textbox', { name: 'Número mostrado no novo aparelho', exact: true });
    await confirmar.fill(prova === '000000' ? '111111' : '000000');
    await origem.getByRole('button', { name: 'Autorizar novo aparelho', exact: true }).click();
    await esperar(origem.getByText(/O número não confere/)).toBeVisible();
    await confirmar.fill(prova);
    await origem.getByRole('button', { name: 'Autorizar novo aparelho', exact: true }).click();
    await esperar(origem.getByText(/Conclua a transferência no novo aparelho/)).toBeVisible();
    await novo.getByRole('button', { name: 'Concluir transferência', exact: true }).click();
    await novo.getByRole('button', { name: sala, exact: true }).click();
    await esperar(novo.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await abrirParticipantes(novo);
    const pessoa = novo.getByRole('listitem').filter({ hasText: '@ana_transferencia' });
    await esperar(pessoa).toContainText('Aninha');
    await esperar(pessoa).toContainText('Você');
    await esperar(pessoa).toContainText('Dono da lista');
  } finally {
    await novoContexto.close();
  }
});

testar('indica a lista em primeiro plano e retira o sinal ao ocultar, desfocar, navegar ou perder conexão', async ({ page: pagina, browser: navegador }) => {
  testar.setTimeout(100_000);
  await iniciar(pagina, 'Ana');
  const codigo = await lerCodigo(pagina);
  await abrirParticipantes(pagina);
  const contexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    await contexto.addInitScript(() => {
      let modo = 'visivel';
      Object.defineProperty(document, 'visibilityState', { get: () => modo === 'oculta' ? 'hidden' : 'visible' });
      Object.defineProperty(document, 'hasFocus', { value: () => modo !== 'sem-foco' });
      window.addEventListener('simular-primeiro-plano', (evento) => {
        modo = (evento as CustomEvent<string>).detail;
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event(modo === 'sem-foco' ? 'blur' : 'focus'));
      });
    });
    const comprador = await contexto.newPage();
    await iniciar(comprador, 'Bruno');
    await comprador.goto(`/join/${codigo}`);
    const bruno = pagina.getByRole('listitem').filter({ hasText: 'Bruno' });
    const sinal = bruno.getByText('Com a lista aberta', { exact: true });
    await esperar(sinal).toBeVisible();
    await esperar(pagina.getByRole('listitem').filter({ hasText: 'Ana' })
      .getByText('Com a lista aberta', { exact: true })).toHaveCount(0);

    for (const modo of ['oculta', 'sem-foco']) {
      await comprador.evaluate((valor) => window.dispatchEvent(new CustomEvent('simular-primeiro-plano', { detail: valor })), modo);
      await esperar(sinal).toHaveCount(0);
      await comprador.evaluate(() => window.dispatchEvent(new CustomEvent('simular-primeiro-plano', { detail: 'visivel' })));
      await esperar(sinal).toBeVisible();
    }

    await comprador.getByRole('button', { name: 'Ver Gastos', exact: true }).click();
    await esperar(sinal).toHaveCount(0);
    await comprador.getByRole('button', { name: 'Retornar à lista principal', exact: true }).click();
    await esperar(sinal).toBeVisible();

    await contexto.setOffline(true);
    await esperar(sinal).toHaveCount(0, { timeout: 18_000 });
    await contexto.setOffline(false);
    await esperar(sinal).toBeVisible({ timeout: 18_000 });
  } finally {
    await contexto.close();
  }
});

testar('transfere a lista, bloqueia o convite do perfil removido e libera a entrada novamente', async ({ page: pagina, browser: navegador }) => {
  testar.setTimeout(100_000);
  await iniciar(pagina, 'Ana');
  const codigo = await lerCodigo(pagina);
  await adicionarItem(pagina, 'Arroz');
  await abrirParticipantes(pagina);
  const contexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const convidado = await contexto.newPage();
    await iniciar(convidado, 'Bruno');
    await convidado.goto(`/join/${codigo}`);
    await esperar(convidado.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await abrirParticipantes(convidado);
    await esperar(convidado.getByRole('listitem').filter({ hasText: 'Bruno' })).toContainText('Contribuidor');
    await esperar(convidado.getByRole('button', { name: 'Remover acesso', exact: true })).toHaveCount(0);
    const bruno = pagina.getByRole('listitem').filter({ hasText: 'Bruno' });
    await bruno.getByRole('button', { name: 'Transferir propriedade', exact: true }).click();
    await pagina.getByRole('alertdialog', { name: 'Transferir propriedade?' })
      .getByRole('button', { name: 'Transferir propriedade', exact: true }).click();
    await esperar(bruno).toContainText('Dono da lista');
    await esperar(pagina.getByRole('listitem').filter({ hasText: 'Ana' })).toContainText('Contribuidor');
    await esperar(pagina.getByRole('button', { name: 'Remover acesso', exact: true })).toHaveCount(0);

    const ana = convidado.getByRole('listitem').filter({ hasText: 'Ana' });
    await ana.getByRole('button', { name: 'Remover acesso', exact: true }).click();
    await convidado.getByRole('alertdialog', { name: 'Remover acesso?' })
      .getByRole('button', { name: 'Remover acesso', exact: true }).click();
    const removidos = convidado.getByRole('region', { name: 'Acessos removidos' });
    await esperar(removidos).toContainText('Ana');
    await esperar(pagina.getByRole('heading', { name: 'Lista indisponível' })).toBeVisible();
    await pagina.goto(`/join/${codigo}`);
    await esperar(pagina.getByText('Acesso removido', { exact: true })).toBeVisible();

    await removidos.getByRole('button', { name: 'Liberar entrada', exact: true }).click();
    await convidado.getByRole('alertdialog', { name: 'Liberar entrada?' })
      .getByRole('button', { name: 'Liberar entrada', exact: true }).click();
    await esperar(removidos).toHaveCount(0);
    await pagina.goto(`/join/${codigo}`);
    await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await esperar(convidado.getByRole('listitem').filter({ hasText: 'Ana' })).toContainText('Contribuidor');
  } finally {
    await contexto.close();
  }
});

async function abrirGoogle(pagina: Pagina, botao: string): Promise<Pagina> {
  const janela = pagina.waitForEvent('popup');
  await pagina.getByRole('button', { name: botao, exact: true }).click();
  const google = await janela;
  await esperar(google.getByRole('button', { name: 'Add new account' })).toBeVisible();
  return google;
}

async function cadastrarContaSimulada(google: Pagina, email: string): Promise<void> {
  await google.getByRole('button', { name: 'Add new account' }).click();
  await google.locator('#email-input').fill(email);
  await google.locator('#sign-in').click();
}

testar('protege e recupera o mesmo perfil em outro navegador, preservando o nome, a sala e o dono', async ({ page: pagina, browser: navegador }) => {
  testar.setTimeout(110_000);
  const email = `perfil-${Date.now()}@example.com`;
  await pagina.context().route(/https:\/\/(unpkg\.com|fonts\.googleapis\.com)\//, (rota) => rota.abort());
  await iniciar(pagina, 'Ana');
  const codigo = await lerCodigo(pagina);
  await adicionarItem(pagina, 'Arroz');
  await esperar(pagina.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  await abrirParticipantes(pagina);
  await pagina.getByText('Meu perfil', { exact: true }).click();
  await pagina.getByRole('textbox', { name: 'Nome fixo', exact: true }).fill('ana_recuperacao');
  await pagina.getByRole('textbox', { name: 'Apelido', exact: true }).fill('Aninha');
  await pagina.getByRole('checkbox', { name: /Confirmo que/ }).check();
  await pagina.getByRole('button', { name: 'Reservar nome fixo', exact: true }).click();
  await esperar(pagina.getByText(/Próxima troca em/)).toBeVisible();
  const googleAntigo = await abrirGoogle(pagina, 'Proteger meu perfil com Google');
  await cadastrarContaSimulada(googleAntigo, email);
  await esperar(pagina.getByText('Perfil protegido com Google', { exact: true })).toBeVisible();
  await pagina.close();

  const contexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    await contexto.route(/https:\/\/(unpkg\.com|fonts\.googleapis\.com)\//, (rota) => rota.abort());
    const novo = await contexto.newPage();
    await novo.goto('/');
    const cancelado = await abrirGoogle(novo, 'Recuperar perfil com Google');
    await cancelado.close();
    await esperar(novo.getByText(/Recuperação cancelada/)).toBeVisible({ timeout: 25_000 });
    const contaErrada = await abrirGoogle(novo, 'Recuperar perfil com Google');
    await cadastrarContaSimulada(contaErrada, `sem-${email}`);
    await esperar(novo.getByText(/ainda não protege um perfil/)).toBeVisible();
    const googleNovo = await abrirGoogle(novo, 'Recuperar perfil com Google');
    await googleNovo.getByText(email, { exact: true }).click();
    await novo.getByRole('button', { name: codigo, exact: true }).click();
    await esperar(novo.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await abrirParticipantes(novo);
    const pessoa = novo.getByRole('listitem').filter({ hasText: '@ana_recuperacao' });
    await esperar(pessoa).toContainText('Aninha');
    await esperar(pessoa).toContainText('Você');
    await esperar(pessoa).toContainText('Dono da lista');
  } finally {
    await contexto.close();
  }
});

testar('reserva nome fixo após confirmação e mostra o apelido e o prazo em Participantes', async ({ page: pagina, browser: navegador }) => {
  testar.setTimeout(60_000);
  await iniciar(pagina, 'Ana');
  const codigo = await lerCodigo(pagina);
  const contexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const convidado = await contexto.newPage();
    await iniciar(convidado, 'Bruno');
    await convidado.goto(`/join/${codigo}`);
    await abrirParticipantes(convidado);
    const linha = convidado.getByRole('listitem').filter({ hasText: 'Dono da lista' });
    await esperar(linha).toContainText('Ana');

    await abrirParticipantes(pagina);
    await pagina.getByText('Meu perfil', { exact: true }).click();
    const confirmar = pagina.getByRole('checkbox', { name: /Confirmo que/ });
    const reservar = pagina.getByRole('button', { name: 'Reservar nome fixo', exact: true });
    await pagina.getByRole('textbox', { name: 'Nome fixo', exact: true }).fill('@Ana_Compras');
    await pagina.getByRole('textbox', { name: 'Apelido', exact: true }).fill('Aninha');
    await esperar(reservar).toBeDisabled();
    await confirmar.check();
    await reservar.click();
    await esperar(pagina.getByText(/Próxima troca em/)).toBeVisible();
    await esperar(pagina.getByRole('textbox', { name: 'Apelido', exact: true })).toBeDisabled();
    await esperar(pagina.getByRole('textbox', { name: 'Nome fixo', exact: true })).toHaveCount(0);
    await esperar(linha).toContainText('Aninha');
    await esperar(linha).toContainText('@ana_compras');

    await pagina.reload();
    await abrirParticipantes(pagina);
    await pagina.getByText('Meu perfil', { exact: true }).click();
    await esperar(pagina.getByRole('textbox', { name: 'Apelido', exact: true })).toHaveValue('Aninha');
    await esperar(pagina.getByText(/Próxima troca em/)).toBeVisible();
  } finally {
    await contexto.close();
  }
});

testar('lista participantes ao vivo e isola os vínculos ao trocar de sala', async ({ page: pagina, browser: navegador }) => {
  await iniciar(pagina, 'Ana');
  const primeiraSala = await lerCodigo(pagina);
  await abrirDialogoDeSala(pagina);
  await pagina.getByLabel('Nome da sala', { exact: true }).fill('Outra lista');
  await pagina.getByRole('button', { name: 'Criar sala', exact: true }).click();
  await esperar(pagina.getByRole('dialog', { name: 'Nova sala ou entrar' })).not.toBeVisible();
  const segundaSala = await lerCodigo(pagina);
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: primeiraSala, exact: true }).click();
  await abrirParticipantes(pagina);
  const pessoas = pagina.getByRole('list', { name: 'Pessoas com acesso à lista' });
  await esperar(pessoas.getByRole('listitem').filter({ hasText: 'Ana' })).toContainText('Dono da lista');
  await esperar(pessoas).toContainText('Você');

  const contexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const convidado = await contexto.newPage();
    await iniciar(convidado, 'Bruno');
    await convidado.goto(`/join/${primeiraSala}`);
    const linhaDoConvidado = pessoas.getByRole('listitem').filter({ hasText: 'Bruno' });
    await esperar(linhaDoConvidado).toContainText('Contribuidor');
    await esperar(linhaDoConvidado).not.toContainText('Você');

    await abrirMenu(pagina);
    await pagina.getByRole('button', { name: `Outra lista ${segundaSala}`, exact: true }).click();
    await abrirParticipantes(pagina);
    await esperar(pagina.getByText(`Pessoas vinculadas à sala ${segundaSala}.`, { exact: true })).toBeVisible();
    await esperar(pessoas.getByRole('listitem')).toHaveCount(1);
    await esperar(pessoas).toContainText('Ana');
    await esperar(linhaDoConvidado).toHaveCount(0);

    await abrirMenu(pagina);
    await pagina.getByRole('button', { name: primeiraSala, exact: true }).click();
    await abrirParticipantes(pagina);
    await esperar(linhaDoConvidado).toBeVisible();
    await abrirMenu(convidado);
    await convidado.getByRole('button', { name: 'Sair da sala', exact: true }).click();
    await convidado.getByRole('button', { name: 'Sair da lista', exact: true }).click();
    await esperar(linhaDoConvidado).toHaveCount(0);
  } finally {
    await contexto.close();
  }
});

testar('criar outra sala mantém a anterior e troca para uma lista vazia', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  const codigoAnterior = await lerCodigo(pagina);
  await abrirDialogoDeSala(pagina);
  await pagina.getByLabel('Nome da sala', { exact: true }).fill('Compras da semana');
  await pagina.getByRole('button', { name: 'Criar sala', exact: true }).click();
  await esperar(pagina.getByRole('dialog', { name: 'Nova sala ou entrar' })).not.toBeVisible();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).not.toBeVisible();
  const novoCodigo = await lerCodigo(pagina);
  esperar(novoCodigo).not.toBe(codigoAnterior);
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: codigoAnterior, exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
});

testar('entrar pelo código de outra sala e reentrar preserva o vínculo existente', async ({ page: pagina, browser: navegador }) => {
  await iniciar(pagina);
  const codigoAnterior = await lerCodigo(pagina);
  const contextoConvidado = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const convidado = await contextoConvidado.newPage();
    await iniciar(convidado);
    await adicionarItem(convidado, 'Feijao');
    const codigoDestino = await lerCodigo(convidado);
    await abrirDialogoDeSala(pagina);
    await pagina.getByRole('button', { name: 'Entrar com código', exact: true }).click();
    await pagina.getByLabel('Código da sala', { exact: true }).fill(codigoDestino.toLowerCase());
    await pagina.getByRole('button', { name: 'Entrar na sala', exact: true }).click();
    await esperar(pagina.getByRole('button', { name: 'Editar Feijao', exact: true })).toBeVisible();
    await abrirMenu(pagina);
    await pagina.getByRole('button', { name: codigoAnterior, exact: true }).click();
    await abrirDialogoDeSala(pagina);
    await pagina.getByRole('button', { name: 'Entrar com código', exact: true }).click();
    await pagina.getByLabel('Código da sala', { exact: true }).fill(codigoDestino);
    await pagina.getByRole('button', { name: 'Entrar na sala', exact: true }).click();
    await esperar(pagina.getByRole('button', { name: 'Editar Feijao', exact: true })).toBeVisible();
    await pagina.reload();
    await esperar(pagina.getByRole('button', { name: 'Editar Feijao', exact: true })).toBeVisible();
  } finally {
    await contextoConvidado.close();
  }
});

testar('código inválido ou inexistente mantém a sala e permite corrigir a entrada', async ({ page: pagina }) => {
  await iniciar(pagina);
  const codigoOriginal = await lerCodigo(pagina);
  await abrirDialogoDeSala(pagina);
  await pagina.getByRole('button', { name: 'Entrar com código', exact: true }).click();
  await pagina.getByLabel('Código da sala', { exact: true }).fill('abc');
  await pagina.getByRole('button', { name: 'Entrar na sala', exact: true }).click();
  await esperar(pagina.getByRole('alert')).toContainText('Código inválido');
  await pagina.getByLabel('Código da sala', { exact: true }).fill('ZZZZ-ZZZZ');
  await pagina.getByRole('button', { name: 'Entrar na sala', exact: true }).click();
  await esperar(pagina.getByRole('alert')).toContainText('Sala não encontrada');
  await pagina.getByRole('button', { name: 'Cancelar', exact: true }).click();
  esperar(await lerCodigo(pagina)).toBe(codigoOriginal);
});

testar('salvar mês vazio ou com pendências explica o impedimento e não grava histórico', async ({ page: pagina }) => {
  await iniciar(pagina);
  await abrirFechamento(pagina);
  await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
  await esperar(pagina.getByRole('status')).toContainText('Adicione itens antes de finalizar');
  await pagina.getByRole('button', { name: 'Retornar à lista principal', exact: true }).click();
  await adicionarItem(pagina, 'Arroz');
  await abrirFechamento(pagina);
  await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
  await esperar(pagina.getByRole('status')).toContainText('antes de fechar o mês');
  await esperar(pagina.getByText('Mês finalizado com sucesso!', { exact: true })).not.toBeVisible();
});

testar('salvar mês grava histórico, mantém a lista por escolha e persiste após recarregar', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await pagina.getByRole('spinbutton', { name: 'Preço unitário de Arroz', exact: true }).fill('12.50');
  await pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await abrirFechamento(pagina);
  await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês finalizado com sucesso!', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Não, manter', exact: true }).click();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Fechar Mês', exact: true }).click();
  await esperar(pagina.getByText('R$ 12,50', { exact: true }).first()).toBeVisible();
  await pagina.getByRole('button', { name: /^\d{4}-\d{2}\b/ }).click();
  const resumo = pagina.getByRole('dialog', { name: /Resumo do mês/ });
  await resumo.locator('summary').filter({ hasText: 'Maior gasto · Arroz' }).click();
  const comprados = resumo.getByRole('list', { name: /Itens comprados em/ });
  await esperar(comprados.getByRole('listitem')).toContainText('Arroz');
  await esperar(comprados.getByRole('listitem')).toContainText('R$ 12,50');
  await esperar(resumo.getByRole('region', { name: 'Lista usada no mês' })).toContainText('Comprado');
  await pagina.keyboard.press('Escape');
  await pagina.getByRole('button', { name: 'Finalizar Mês Atual', exact: true }).click();
  await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês já registrado', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Cancelar', exact: true }).click();
});

testar('salvar um mês anterior e sobrescrever mantém o período selecionado', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Leite');
  await pagina.getByRole('button', { name: 'Marcar Leite como comprado', exact: true }).click();
  await abrirFechamento(pagina);
  await pagina.getByRole('button', { name: /Mês Anterior Registrar/ }).click();
  const primeiroMes = pagina.getByRole('button').filter({ hasText: /^.*\d{4}-\d{2}$/ }).first();
  await primeiroMes.click();
  await pagina.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês finalizado com sucesso!', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Não, manter', exact: true }).click();
  await pagina.getByRole('button', { name: 'Finalizar Mês Atual', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Fechamento de Mês', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: /Mês Anterior Registrar/ }).click();
  await pagina.getByRole('button').filter({ hasText: 'Já registrado' }).first().click();
  await pagina.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês já registrado', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Sobrescrever', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês finalizado com sucesso!', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Não, manter', exact: true }).click();
});

testar('limpar depois de salvar apaga só a lista e mantém o mês no histórico', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Leite');
  await pagina.getByRole('button', { name: 'Marcar Leite como comprado', exact: true }).click();
  await abrirFechamento(pagina);
  await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês finalizado com sucesso!', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Sim, limpar', exact: true }).click();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Abrir menu', exact: true })).toBeVisible();
  await esperar(pagina.getByRole('button', { name: 'Editar Leite', exact: true })).not.toBeVisible();
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Fechar Mês', exact: true }).click();
  await esperar(pagina.getByText(/1 item/).first()).toBeVisible();
});

testar('fechamento sem conexão avisa e permite salvar depois de reconectar', async ({ page: pagina, context: contexto }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true }).click();
  await abrirFechamento(pagina);
  await contexto.setOffline(true);
  try {
    await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
    await esperar(pagina.getByRole('status')).toContainText('Conecte-se à internet');
    await esperar(pagina.getByRole('heading', { name: 'Mês finalizado com sucesso!', exact: true })).not.toBeVisible();
  } finally {
    await contexto.setOffline(false);
  }
  await pagina.getByRole('button', { name: 'Finalizar Mês Atual', exact: true }).click();
  await pagina.getByRole('button', { name: /Mês Atual Fecha/ }).click();
  await esperar(pagina.getByRole('heading', { name: 'Mês finalizado com sucesso!', exact: true })).toBeVisible();
});

testar('editar quantidade e preço, marcar e remover persiste depois de recarregar', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await pagina.getByRole('button', { name: 'Aumentar quantidade', exact: true }).click();
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await pagina.getByRole('spinbutton', { name: 'Preço unitário de Arroz', exact: true }).fill('5');
  await pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true }).click();
  // A marcação é otimista. A recarga verifica o dado depois da confirmação.
  await esperar(pagina.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await esperar(pagina.getByText('R$ 10,00', { exact: true }).first()).toBeVisible();
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await pagina.getByRole('button', { name: 'Remover Arroz', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).not.toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Abrir menu', exact: true })).toBeVisible();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).not.toBeVisible();
});

testar('importar texto permite revisar, cancelar, importar e exportar PDF', async ({ page: pagina }) => {
  await pagina.setViewportSize({ width: 390, height: 640 });
  await iniciar(pagina);
  await pagina.getByRole('button', { name: 'Importar Lista', exact: true }).click();
  await pagina.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await esperar(pagina.getByRole('dialog', { name: 'Importar lista', exact: true })).not.toBeVisible();
  await pagina.getByRole('button', { name: 'Importar Lista', exact: true }).click();
  await pagina.getByRole('button', { name: /Importar por texto/ }).click();
  await pagina.getByRole('dialog', { name: 'Importar lista', exact: true }).getByRole('textbox').fill('arroz 2 5,00\nleite 1 4,00');
  await pagina.getByRole('button', { name: 'Revisar', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Revisar itens', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Importar 2 itens', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: /Editar arroz/i })).toBeVisible();
  await esperar(pagina.getByRole('button', { name: /Editar leite/i })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: /Editar arroz/i })).toBeVisible();
  await abrirMenu(pagina);
  const arquivoPendente = pagina.waitForEvent('download');
  await pagina.getByRole('button', { name: 'Exportar para PDF', exact: true }).click();
  const arquivo = await arquivoPendente;
  esperar(arquivo.suggestedFilename()).toMatch(/\.pdf$/);
  esperar(await arquivo.failure()).toBeNull();
});

testar('marcar, desmarcar e excluir a lista inteira persiste após recarregar', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await adicionarItem(pagina, 'Leite');
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Marcar toda a lista como comprada', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await esperar(pagina.getByRole('button', { name: 'Marcar Leite como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Desmarcar todos', exact: true }).click();
  await pagina.getByRole('button', { name: 'Desmarcar tudo', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Marcar Leite como comprado', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Excluir todos os itens', exact: true }).click();
  await pagina.getByRole('button', { name: 'Sim, excluir tudo', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).not.toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Abrir menu', exact: true })).toBeVisible();
  await esperar(pagina.getByRole('button', { name: 'Editar Leite', exact: true })).not.toBeVisible();
});

testar('convite por link troca a sala de outro usuário e mantém o acesso após recarga', async ({ page: pagina, browser: navegador }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  const codigo = await lerCodigo(pagina);
  const contextoConvidado = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const convidado = await contextoConvidado.newPage();
    await iniciar(convidado);
    await adicionarItem(convidado, 'Leite');
    await convidado.goto(`/join/${codigo}`);
    await esperar(convidado.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await esperar(convidado.getByRole('button', { name: 'Editar Leite', exact: true })).not.toBeVisible();
    await convidado.reload();
    await esperar(convidado.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
  } finally {
    await contextoConvidado.close();
  }
});

testar('scanner recusa URL fora da SEFAZ antes de consultar a API', async ({ page: pagina }) => {
  await iniciar(pagina);
  let consultasDaNota = 0;
  pagina.on('request', (requisicao) => {
    if (requisicao.url().includes('/api/lookup-nfce')) consultasDaNota++;
  });
  await pagina.getByRole('button', { name: 'Escanear', exact: true }).click();
  await pagina.getByRole('button', { name: 'Digitar URL manualmente', exact: true }).click();
  await pagina.getByPlaceholder('Cole a URL da NFC-e aqui').fill('https://exemplo.com/nota');
  await pagina.getByRole('button', { name: 'OK', exact: true }).click();
  await esperar(pagina.getByText('QR Code não é de uma NFC-e. Aponte para o QR Code de uma Nota Fiscal de Consumo Eletrônica.', { exact: true })).toBeVisible();
  esperar(consultasDaNota).toBe(0);
});

testar('registra a NFC-e em um mês anterior e permite reutilizar a lista planejada após recarregar', async ({ page: pagina }) => {
  const chaveDaNota = `13${'1'.repeat(42)}`;
  await pagina.route('**/api/lookup-nfce', (rota) => rota.fulfill({
    json: {
      html: `<!doctype html><html><body>
        <table id="tabResult"><tr>
          <td><span class="txtTit">LEITE INTEGRAL</span><span class="Rqtd">Qtde.: 2</span><span class="vlUnit">6,00</span></td>
          <td><span class="vlTotal">12,00</span></td>
        </tr></table>
        <div>Valor total R$ 12,00</div>
      </body></html>`,
    },
  }));
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await pagina.getByRole('button', { name: 'Escanear', exact: true }).click();
  await pagina.getByRole('button', { name: 'Digitar URL manualmente', exact: true }).click();
  await pagina.getByPlaceholder('Cole a URL da NFC-e aqui').fill(`https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=${chaveDaNota}|3|1`);
  await pagina.getByRole('button', { name: 'OK', exact: true }).click();
  const processamento = pagina.getByRole('alertdialog', { name: 'Processar nota fiscal' });
  await processamento.getByRole('checkbox', { name: /Salvar uma cópia da lista atual/ }).check();
  await processamento.getByRole('button', { name: 'Processar nota', exact: true }).click();

  await pagina.getByRole('button', { name: 'Escolher mês', exact: true }).click();
  const seletor = pagina.getByRole('dialog', { name: 'Salvar nota fiscal' });
  await seletor.getByRole('button', { name: /Mês Anterior/ }).click();
  const mes = seletor.getByRole('button', { name: /\d{4}-\d{2}/ }).first();
  const mesEscolhido = (await mes.innerText()).match(/\d{4}-\d{2}/)?.[0];
  esperar(mesEscolhido).toBeTruthy();
  await mes.click();
  await seletor.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await esperar(pagina.getByRole('heading', { name: 'Notas fiscais pendentes' })).toHaveCount(0);
  await pagina.getByRole('button', { name: new RegExp(String(mesEscolhido)) }).click();
  await esperar(pagina.getByRole('heading', { name: 'Notas fiscais registradas' })).toBeVisible();
  const resumo = pagina.getByRole('dialog', { name: /Resumo do mês/ });
  await resumo.locator('summary').filter({ hasText: /Maior gasto · Leite integral/i }).click();
  await esperar(resumo.getByRole('list', { name: /Itens comprados em/ })).toContainText('R$ 12,00');
  const listaDoMes = resumo.getByRole('region', { name: 'Lista usada no mês' });
  await esperar(listaDoMes.getByRole('listitem')).toContainText('Arroz');
  await esperar(listaDoMes.getByRole('listitem')).toContainText('Pendente');
  const download = pagina.waitForEvent('download');
  await pagina.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
  esperar((await download).suggestedFilename()).toMatch(/\.pdf$/i);
  await pagina.keyboard.press('Escape');

  await pagina.getByRole('button', { name: 'Retornar à lista principal' }).click();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toBeVisible();
  await esperar(pagina.getByRole('button', { name: /Editar Leite/i })).toHaveCount(0);
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Excluir todos os itens', exact: true }).click();
  await pagina.getByRole('button', { name: 'Sim, excluir tudo', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toHaveCount(0);

  await pagina.reload();
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: 'Fechar Mês', exact: true }).click();
  await pagina.getByRole('button', { name: 'Reutilizar lista salva', exact: true }).click();
  await esperar(pagina.getByText('Itens da cópia adicionados à lista atual.', { exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Retornar à lista principal' }).click();
  await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toBeVisible();
});


testar('adicionar quantidade fracionária, renomear e pausar mantém os dados após recarga', async ({ page: pagina }) => {
  await pagina.setViewportSize({ width: 360, height: 740 });
  await iniciar(pagina);
  await pagina.getByRole('textbox', { name: 'Nome do item', exact: true }).fill('Banana');
  await pagina.getByRole('spinbutton', { name: 'Quantidade', exact: true }).fill('0.75');
  await pagina.getByRole('button', { name: 'Adicionar item', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Editar banana', exact: true })).toBeVisible();
  await esperar(pagina.getByText('0,75', { exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Editar banana', exact: true }).click();
  await pagina.getByRole('textbox', { name: 'Editar nome do produto', exact: true }).fill('Banana prata');
  await pagina.getByRole('textbox', { name: 'Editar nome do produto', exact: true }).press('Enter');
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await pagina.getByRole('button', { name: 'Pausar item', exact: true }).click();
  await esperar(pagina.getByText('Pausado', { exact: true })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Editar Banana prata', exact: true })).toBeVisible();
  await esperar(pagina.getByText('0,75', { exact: true })).toBeVisible();
  await esperar(pagina.getByText('Pausado', { exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await pagina.getByRole('button', { name: 'Reativar item', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: 'Marcar Banana prata como comprado', exact: true })).toBeEnabled();
  await esperar(pagina.getByRole('textbox', { name: 'Nome do item', exact: true })).toBeInViewport();
});


testar('criar categoria, mover item e conferir a categoria depois de recarregar', async ({ page: pagina }) => {
  await iniciar(pagina);
  await pagina.getByRole('button', { name: 'Selecionar categoria', exact: true }).click();
  await pagina.getByRole('button', { name: 'Nova categoria', exact: true }).click();
  await pagina.getByPlaceholder('Ex: Padaria, Pet, Farmácia…').fill('Despensa');
  await pagina.getByRole('button', { name: 'Criar', exact: true }).click();
  await esperar(pagina.getByRole('dialog', { name: 'Nova categoria', exact: true })).not.toBeVisible();
  await adicionarItem(pagina, 'Arroz');
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await pagina.getByRole('combobox', { name: 'Categoria de Arroz', exact: true }).selectOption({ label: 'Despensa' });
  await esperar(pagina.getByRole('checkbox', { name: 'Marcar ou desmarcar itens de Despensa', exact: true })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
  await pagina.getByRole('button', { name: 'Expandir detalhes', exact: true }).click();
  await esperar(pagina.getByRole('combobox', { name: 'Categoria de Arroz', exact: true })).toHaveValue('despensa');
});

testar('renomear sala e escolher tema persistem depois de recarregar', async ({ page: pagina }) => {
  await iniciar(pagina);
  await abrirMenu(pagina);
  await pagina.getByRole('button', { name: /^Renomear / }).click();
  await pagina.getByRole('textbox', { name: /^Novo nome para / }).fill('Compras de casa');
  await pagina.getByRole('button', { name: 'Salvar nome da sala', exact: true }).click();
  await esperar(pagina.getByRole('button', { name: /^Compras de casa / })).toBeVisible();
  await pagina.getByRole('button', { name: 'Configurações', exact: true }).click();
  await pagina.getByRole('button', { name: 'Escuro', exact: true }).click();
  await esperar(pagina.locator('html')).toHaveClass(/dark/);
  await pagina.reload();
  await esperar(pagina.locator('html')).toHaveClass(/dark/);
  await abrirMenu(pagina);
  await esperar(pagina.getByRole('button', { name: /^Compras de casa / })).toBeVisible();
});

testar('mudança feita por participante aparece para o dono sem recarregar', async ({ page: pagina, browser: navegador }) => {
  await iniciar(pagina);
  const codigo = await lerCodigo(pagina);
  const contexto = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const participante = await contexto.newPage();
    await iniciar(participante);
    await participante.goto(`/join/${codigo}`);
    await esperar(participante.getByRole('button', { name: 'Abrir menu', exact: true })).toBeVisible();
    await adicionarItem(participante, 'Feijao');
    await esperar(pagina.getByRole('button', { name: 'Editar Feijao', exact: true })).toBeVisible();
    await participante.getByRole('button', { name: 'Marcar Feijao como comprado', exact: true }).click();
    await esperar(pagina.getByRole('button', { name: 'Marcar Feijao como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await contexto.close();
  }
});


testar('a mesma sala funciona em duas abas do mesmo navegador', async ({ page: pagina, context: contexto }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await esperar(pagina.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  const secondTab = await contexto.newPage();
  try {
    await secondTab.goto('/');
    await esperar(secondTab.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await secondTab.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true }).click();
    await esperar(pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await esperar(secondTab.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  } finally {
    await secondTab.close();
  }
});

testar('item criado sem conexão é enviado e preservado depois de reconectar', async ({ page: pagina, context: contexto }) => {
  await iniciar(pagina);
  await contexto.setOffline(true);
  try {
    await adicionarItem(pagina, 'Arroz');
    await esperar(pagina.getByTitle(/aguardando conexão/)).toBeVisible();
  } finally {
    await contexto.setOffline(false);
  }
  await esperar(pagina.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
});

testar('sair da sala compartilhada preserva os itens do proprietário e permite reentrar', async ({ page: pagina, browser: navegador }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  const codigo = await lerCodigo(pagina);
  const context = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const guest = await context.newPage();
    await iniciar(guest);
    await guest.goto(`/join/${codigo}`);
    await esperar(guest.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await abrirMenu(guest);
    await guest.getByRole('button', { name: 'Sair da sala', exact: true }).click();
    await guest.getByRole('button', { name: 'Sair da lista', exact: true }).click();
    await esperar(guest.getByRole('button', { name: 'Criar nova lista', exact: true })).toBeVisible();
    await esperar(pagina.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await guest.goto(`/join/${codigo}`);
    await esperar(guest.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

testar('excluir sala encerra o acesso do participante e impede voltar pelo convite antigo', async ({ page: pagina, browser: navegador }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  const codigo = await lerCodigo(pagina);
  const context = await navegador.newContext({ baseURL: 'http://127.0.0.1:8081' });
  try {
    const guest = await context.newPage();
    await iniciar(guest);
    await guest.goto(`/join/${codigo}`);
    await esperar(guest.getByRole('button', { name: 'Editar Arroz', exact: true })).toBeVisible();
    await abrirMenu(pagina);
    await pagina.getByRole('button', { name: 'Excluir lista', exact: true }).click();
    await pagina.getByRole('button', { name: 'Excluir para todos', exact: true }).click();
    await esperar(guest.getByRole('heading', { name: /Lista (encerrada|indisponível)/ })).toBeVisible();
    await guest.goto(`/join/${codigo}`);
    await esperar(guest.getByText(/não encontrada|não foi encontrada|não existe/i).first()).toBeVisible();
  } finally {
    await context.close();
  }
});


testar('categoria escolhida antes de adicionar prevalece sobre a identificação automática', async ({ page: pagina }) => {
  await iniciar(pagina);
  await pagina.getByRole('button', { name: 'Selecionar categoria', exact: true }).click();
  await pagina.getByRole('button', { name: 'Limpeza', exact: true }).click();
  await pagina.getByRole('textbox', { name: 'Nome do item', exact: true }).fill('Arroz');
  await pagina.getByRole('button', { name: 'Adicionar item', exact: true }).click();
  await esperar(pagina.getByRole('checkbox', { name: 'Marcar ou desmarcar itens de Limpeza', exact: true })).toBeVisible();
  await esperar(pagina.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByRole('checkbox', { name: 'Marcar ou desmarcar itens de Limpeza', exact: true })).toBeVisible();
});


testar('link de fechamento exige a sala correta e salva somente o mês da sala ativa correspondente', async ({ page: pagina }) => {
  await iniciar(pagina);
  await adicionarItem(pagina, 'Arroz');
  await pagina.getByRole('button', { name: 'Marcar Arroz como comprado', exact: true }).click();
  await esperar(pagina.getByTitle('Sincronizado', { exact: true })).toBeVisible();
  const code = await lerCodigo(pagina);
  await pagina.goto('/room/OTHER-ROOM/finalize');
  await esperar(pagina.getByRole('heading', { name: 'Abra a sala antes de finalizar', exact: true })).toBeVisible();
  await esperar(pagina.getByRole('button', { name: 'Finalizar Mês', exact: true })).toHaveCount(0);
  await esperar(pagina.getByRole('link', { name: 'Abrir sala do link', exact: true })).toHaveAttribute('href', '/join/OTHER-ROOM');
  await pagina.goto(`/room/${code}/finalize`);
  await pagina.getByRole('button', { name: 'Finalizar Mês', exact: true }).click();
  await esperar(pagina.getByText('Mês finalizado com sucesso!', { exact: true })).toBeVisible();
  await pagina.reload();
  await esperar(pagina.getByText('Mês finalizado com sucesso!', { exact: true })).not.toBeVisible();
  await pagina.getByRole('button', { name: 'Finalizar Mês', exact: true }).click();
  await esperar(pagina.getByText('Mês já finalizado', { exact: true })).toBeVisible();
});

testar.describe('Leitor com dispositivo de câmera do Chrome', () => {
  testar('mostra o vídeo com a política de produção e desliga a câmera ao fechar', async ({ playwright }) => {
    const cameraBrowser = await playwright.chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream'] });
    const cameraContext = await cameraBrowser.newContext({ baseURL: 'http://127.0.0.1:8081', permissions: ['camera', 'local-network-access'] });
    const pagina = await cameraContext.newPage();
    try {
      const deployment = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
        headers: Array<{ headers: Array<{ key: string; value: string }> }>;
      };
      const policy = deployment.headers.flatMap((entry) => entry.headers)
        .find((header) => header.key === 'Permissions-Policy');
      esperar(policy).toBeDefined();
      await pagina.route('http://127.0.0.1:8081/', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), 'Permissions-Policy': policy?.value ?? '' } });
      });
      await iniciar(pagina);
      await pagina.getByRole('button', { name: 'Escanear', exact: true }).click();
      await esperar(pagina.getByText('Escaneando...', { exact: true })).toBeVisible();
      const video = pagina.locator('video');
      await esperar(video).toBeVisible();
      await esperar.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(2);
      const tracks = await video.evaluateHandle((element: HTMLVideoElement) => (element.srcObject as MediaStream).getTracks());
      await pagina.keyboard.press('Escape');
      await esperar(pagina.getByRole('dialog', { name: 'Escanear NFC-e' })).not.toBeVisible();
      await esperar.poll(() => tracks.evaluate((capturedTracks) => capturedTracks.every((track) => track.readyState === 'ended'))).toBe(true);
      await tracks.dispose();
    } finally {
      await cameraBrowser.close();
    }
  });
});
