# Visão — Previsão de compra e memória de preços

> Status: **descoberta** (nada implementado). Documento de produto, não de arquitetura.
> Referência de arquitetura vigente: `docs/architecture/OPERATIONAL_ARCHITECTURE.md`.

## 1. A promessa

**Sair de casa sabendo quanto vai gastar — e voltar sabendo quanto gastou de verdade.**

São duas metades de um mesmo ciclo:

| Metade | Pergunta do usuário | Fonte da resposta |
|---|---|---|
| **Antes** | "quanto essa lista vai custar?" | histórico de notas anteriores (estimativa) |
| **Depois** | "quanto eu gastei, onde e em quê?" | a nota fiscal escaneada (fato) |

A metade "depois" o sistema já faz. A metade "antes" é o que falta — e ela só existe se a
metade "depois" for confiável. Por isso o trabalho começa na verdade do registro, não na
estimativa.

## 2. O fluxo canônico (o que o usuário já faz)

```
cria a lista → vai ao mercado → conclui a lista → escaneia o QR da nota
   → sistema registra a nota → metadados (loja, local, valores) → ciclo reinicia
```

**Regra de ouro: nenhum passo novo.** Toda capacidade nova tem que pegar carona nesse
fluxo. Se uma feature exige um passo extra do usuário, ela morre no uso real — e não entra.

## 3. Princípio anti-dependência (decisão de produto)

O usuário **não** deve precisar de disciplina, constância ou "progressão" para extrair
valor. Consequências operacionais:

1. **Zero gamificação.** Sem streak, sem meta, sem badge, sem "você está no nível 3".
2. **Zero campo obrigatório.** A estimativa é dica; o campo continua livre.
3. **Zero bloqueio.** Sem nota anterior, o app funciona exatamente como hoje.
4. **Degradação silenciosa.** Com 0 notas, nada aparece. Com 1, aparece "como na última
   vez". Com 2+, aparece a mediana. A qualidade sobe sozinha, sem pedir nada.
5. **Nunca parecer cobrança.** Nenhum aviso do tipo "faz 3 meses que você não escaneia".

A dependência aceitável é a que o próprio fluxo já tem: quem escaneia a nota ganha mais;
quem não escaneia não perde nada.

## 4. O modelo de três camadas (núcleo do desenho)

Hoje a ingestão da nota **mistura** três coisas que precisam viver separadas:

| Camada | Natureza | Quem edita | Onde mora |
|---|---|---|---|
| **Planejado** | a lista viva da casa | usuário | sala (`salas/{sala}/items`) |
| **Comprado** | o que a nota diz, com o nome fiscal transcrito | ninguém (imutável) | histórico do mês (`notasFiscais[]`) |
| **Conferência** | o vínculo entre os dois | usuário, quando quiser | histórico do mês (`correspondencias`) |

O erro atual: item da nota sem correspondência vira **item novo na lista viva**
(`adicionarItensDeImpulso`), poluindo o planejado com nomes fiscais
(`"BISC CHOC 180G"`). A partir daqui, a regra passa a ser:

> A nota **nunca** altera a lista planejada. Ela cria a **Compra** (imutável) e a
> **Conferência** (vínculo explícito). A lista planejada só muda por ação do usuário.

## 5. Honestidade da estimativa (regra de UI)

Toda estimativa precisa dizer, na própria tela:

- que é **cálculo do sistema**, não preço da loja;
- **onde** foi calculada (mesma loja / outras lojas / categoria);
- **quantas** compras sustentam o número e **de quando** é a mais recente.

Exemplo: `≈ R$ 5,80 · 3 compras nesta loja · última em set/2026 · estimativa, não é o preço da loja`

## 6. Não-objetivos (para não virar escopo infinito)

- ❌ Preço em tempo real de gôndola / scraping de mercado.
- ❌ Comparar preço entre usuários ou entre salas (privacidade).
- ❌ Gamificação, ranking, meta de economia imposta.
- ❌ Previsão "exata" — é faixa/estimativa, e será sempre rotulada como tal.
- ❌ Cobrar do usuário que escaneie a nota.
- ❌ Substituir a lista: a estimativa é enfeite do campo, não regra de negócio.

## 7. Frase de posicionamento (semente do nome)

> "Sua casa sabe quanto custa."
> "Saia de casa sabendo quanto vai gastar."
