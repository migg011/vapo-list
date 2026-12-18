import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AddItemForm from '../FormularioDeAdicao';

vi.mock('@/ganchos/ui/useSugestaoDeQuantidade', () => ({
  useSugestaoDeQuantidade: () => ({ getSuggestion: () => null }),
}));

function setup() {
  const onAdd = vi.fn(async () => ({ kind: 'added' }));
  const onAddParsed = vi.fn<NonNullable<Parameters<typeof AddItemForm>[0]['onAddParsed']>>(async () => 'importado');
  render(<AddItemForm categories={[{ id: 'outros', name: 'Outros', color: '#888' }]} onAdd={onAdd} onAddParsed={onAddParsed} onAddCategory={() => {}} />);
  return { onAdd, onAddParsed };
}

function submit() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Nome do item' }), { target: { value: 'Arroz' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Quantidade' }), { target: { value: '0.75' } });
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar item' }));
}

describe('Adição pela interface', () => {
  it('preserva a quantidade fracionária informada no campo', async () => {
    const { onAddParsed } = setup();
    submit();
    await waitFor(() => expect(onAddParsed).toHaveBeenCalledWith(expect.objectContaining({ qty: 0.75 })));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Nome do item' })).toHaveValue(''));
  });

  it('preserva o texto e explica quando a gravação é recusada', async () => {
    const { onAddParsed } = setup();
    onAddParsed.mockResolvedValue('recusado');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível adicionar');
    expect(screen.getByRole('textbox', { name: 'Nome do item' })).toHaveValue('Arroz');
  });

  it('impede uma segunda submissão enquanto aguarda a primeira', async () => {
    const { onAddParsed } = setup();
    let finish: (result: 'importado') => void = () => {};
    onAddParsed.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    submit();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar item' }));
    expect(onAddParsed).toHaveBeenCalledTimes(1);
    finish('importado');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Adicionar item' })).toBeEnabled());
  });

  it('apresenta falha de persistência e permite tentar novamente', async () => {
    const { onAddParsed } = setup();
    onAddParsed.mockRejectedValueOnce(new Error('Falha simulada'));
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Tente novamente');
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar item' }));
    await waitFor(() => expect(onAddParsed).toHaveBeenCalledTimes(2));
  });
  it('respeita a categoria selecionada mesmo quando o produto tem categoria automática', async () => {
    const { onAddParsed } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar categoria' }));
    fireEvent.click(screen.getByRole('button', { name: /^Outros$/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome do item' }), { target: { value: 'Arroz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar item' }));
    await waitFor(() => expect(onAddParsed).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'outros' })));
  });

});
