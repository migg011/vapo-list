import { test as testar, expect as esperar, type Page as Pagina } from '@playwright/test';

async function iniciar(pagina: Pagina): Promise<void> {
  await pagina.goto('/');
  await pagina.getByPlaceholder('Ex: Miguel, Maria...').fill('Pessoa de teste');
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
