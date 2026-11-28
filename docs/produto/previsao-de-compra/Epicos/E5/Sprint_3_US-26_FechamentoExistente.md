# Contrato — Sprint E5-3: Fechamento do mês existente continua funcionando

> Ler junto com `../../00-VISAO.md`, `../../01-DESCOBERTA.md`, `../../02-BACKLOG.md`,
> `../README.md`, `Sprint_2_US-25_LimparProximoMes.md` e `docs/processo/FLUXO-DE-BRANCHES.md`.

---

## 1. Contexto

O fluxo de fechar o mês (`PaginaDeFinalizarMes` → `salvarNotaNoHistorico` →
`limparListaViva` se houver) **já existe e funciona**. US-24 e US-25 são ações
**pós-fechamento**, opcionais, que o usuário dispara **depois** que o mês já foi
fechado e salvo no histórico.

Esta sprint garante que **nada quebrou** no fluxo original.

---

## 2. Escopo

| ID | Entrega |
|---|---|
| US-26 | Teste de regressão completo do fluxo "Finalizar mês" |
| US-26b | Fluxo: lista viva → escanear NFC-e → conferir → fechar mês → histórico salvo → lista viva limpa (se configurado) |
| US-26c | US-24 ("Repetir") e US-25 ("Limpar") **não** interferem no fechamento — só aparecem **após** sucesso |
| US-26d | Teste de fumaça: fechamento sem NFC-e (só lista manual) continua funcionando |

**Fora de escopo:** lógica de US-24/US-25 (já prontas), UI nova.

---

## 3. Comportamento exigido

### Teste de integração em `src/paginas/__tests__/PaginaDeFinalizarMes.test.tsx`

```ts
it("fechar mês salva no histórico e limpa lista viva (fluxo original)", async () => {
  // 1. Lista viva com itens
  const sala = await criarSalaComItens([...]);

  // 2. Processar uma NFC-e
  await processarNfce(sala.id, nfceMock);

  // 3. Conferir itens
  await confirmarCorrespondencias(sala.id, [...]);

  // 4. Fechar mês
  const resultado = await finalizarMes(sala.id);

  // 5. Afirmar:
  expect(resultado.sucesso).toBe(true);
  expect(resultado.registroDoHistorico).toBeDefined();
  expect(resultado.registroDoHistorico.notasFiscais.length).toBeGreaterThan(0);
  expect(resultado.registroDoHistorico.totalSpent).toBeGreaterThan(0);

  // 6. Lista viva: se configuração "limpar ao fechar" = true → vazia
  //    (comportamento atual preservado)
  const listaApos = await lerListaViva(sala.id);
  if (config.limparAoFechar) expect(listaApos).toHaveLength(0);
});

it("US-24 e US-25 só aparecem APÓS fechar com sucesso", async () => {
  // Renderizar PaginaDeFinalizarMes ANTES de fechar
  const { queryByText } = render(<PaginaDeFinalizarMes ... />);
  expect(queryByText("Repetir esta lista")).not.toBeInTheDocument();
  expect(queryByText("Limpar para o próximo mês")).not.toBeInTheDocument();

  // Fechar com sucesso
  await userEvent.click(screen.getByText("Finalizar mês"));
  await waitFor(() => screen.getByText("Mês finalizado"));

  // Agora aparecem
  expect(screen.getByText("Repetir esta lista")).toBeInTheDocument();
  expect(screen.getByText("Limpar para o próximo mês")).toBeInTheDocument();
});
```

---

## 4. Invariantes

- ✅ Fluxo original **inalterado** — US-24/US-25 são aditivos, pós-fechamento.
- ✅ `salvarNotaNoHistorico` continua gravando `RegistroDoHistorico` com
  `notasFiscais[]`, `totalSpent`, `totalProjected`, `categoryTotals`.
- ✅ `limparListaViva` (se habilitado) continua funcionando como hoje.
- ❌ US-24/US-25 **não** rodam durante o fechamento — só após sucesso.

---

## 5. Arquivos que esta sprint pode tocar

| Arquivo | Mudança |
|---|---|
| `src/paginas/__tests__/PaginaDeFinalizarMes.test.tsx` | testes de regressão (adicionar ao existente) |
| `src/paginas/PaginaDeFinalizarMes.tsx` | garantir que botões US-24/US-25 só renderizam pós-sucesso (já no contrato US-24/25) |

**Não tocar:** lógica de fechamento (`historicoDaNota.ts`, `comprasPreservadas.ts`),
`firestore.rules`, `esquema.ts`, `traducao.ts`.

---

## 6. Critérios de aceite (testáveis)

1. Fluxo completo (lista → NFC-e → conferir → fechar) → histórico salvo com dados corretos.
2. Lista viva limpa (se configuração ativa) ou mantida (se inativa) — comportamento atual preservado.
3. Botões "Repetir" e "Limpar" **não** aparecem antes de fechar; aparecem **após** sucesso.
4. Fechamento sem NFC-e (só lista manual) → funciona idêntico.
5. Zero regressão: todos os testes existentes de `PaginaDeFinalizarMes` continuam passando.

---

## 7. Gates de saída

```bash
npm run test
npm run lint
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

Verde nos quatro. Commit: `test(compras): regressao do fechamento de mes pos US-24/25`. PR para `dev`.

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Teste flaky por async | `waitFor` + `act` corretos; mock de timers se necessário |
| Mock de `salvarNotaNoHistorico` complexo | Usar `vi.mock` no nível do módulo; testar integração real em E2E separado |