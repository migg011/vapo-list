import { describe, it, expect } from 'vitest';
import { categorizar, categorizarParaId } from '@/servicos/categorizacao/categorizador';
import { PADROES } from '@/servicos/categorizacao/dicionarioDePadroes';
import { PONTUACOES_POR_TOKEN, PALAVRAS_DE_PARADA } from '@/servicos/categorizacao/dicionarioDeTokens';
import { normalizarNome, tokenizar } from '@/servicos/categorizacao/normalizador';

describe('Auditoria do mecanismo de categorização', () => {
  const itensDeTeste = [
    { nome: 'leite em pó', esperado: 'laticinios' },
    { nome: 'detergente ypê', esperado: 'limpeza' },
    { nome: 'água sanitária', esperado: 'limpeza' },
    { nome: 'papel toalha', esperado: 'limpeza' },
    { nome: 'sabão em pó', esperado: 'limpeza' },
    { nome: 'sabão líquido', esperado: 'limpeza' },
    { nome: 'café solúvel', esperado: 'bebidas' },
    { nome: 'café em pó', esperado: 'mercearia' },
    { nome: 'manteiga', esperado: 'laticinios' },
    { nome: 'margarina', esperado: 'laticinios' },
    { nome: 'queijo mussarela', esperado: 'laticinios' },
    { nome: 'iogurte natural', esperado: 'laticinios' },
    { nome: 'frango congelado', esperado: 'carnes' },
    { nome: 'carne moída', esperado: 'carnes' },
    { nome: 'Peixe Tambaqui Roelo Kg', esperado: 'carnes' },
    { nome: 'Maracuja Kg', esperado: 'hortifruti' },
    { nome: 'Chicken Fgo Perd Trad 1 kg', esperado: 'carnes' },
    { nome: 'Enx Bucal Colgate Clean Mint 500 ml', esperado: 'higiene' },
    { nome: 'Enxaguante Bucal Colgate 500 ml', esperado: 'higiene' },
    { nome: 'Gelat Po Oetker Morango 20 g', esperado: 'mercearia' },
    { nome: 'Gelatina Em Pó Oetker Uva 20 g', esperado: 'mercearia' },
    { nome: 'Mist Lact Cond Mococa 395 g', esperado: 'laticinios' },
    { nome: 'Mistura Láctea Condensada Mococa 395 g', esperado: 'laticinios' },
    { nome: 'Qj Mussarela Toya Fat Kg', esperado: 'laticinios' },
    { nome: 'Refresco Mid Maracuja 20 g', esperado: 'bebidas' },
    { nome: 'Ling Fgo Aurora Emb Kg', esperado: 'carnes' },
    { nome: 'Steak Fgo Perd Emp 100 g', esperado: 'congelados' },
    { nome: 'Lasanha à Bolonhesa 600 g', esperado: 'congelados' },
    { nome: 'Polpa de Acerola 100 g', esperado: 'congelados' },
    { nome: 'Caldo Sazon Carne 32.5 g', esperado: 'mercearia' },
    { nome: 'alface americana', esperado: 'hortifruti' },
    { nome: 'tomate cereja', esperado: 'hortifruti' },
    { nome: 'banana prata', esperado: 'hortifruti' },
    { nome: 'cenoura', esperado: 'hortifruti' },
    { nome: 'CENOURA KG', esperado: 'hortifruti' },
    { nome: 'arroz integral', esperado: 'mercearia' },
    { nome: 'feijão preto', esperado: 'mercearia' },
    { nome: 'macarrão espaguete', esperado: 'mercearia' },
    { nome: 'óleo de soja', esperado: 'mercearia' },
    { nome: 'vinagre de maçã', esperado: 'mercearia' },
    { nome: 'sal grosso', esperado: 'mercearia' },
    { nome: 'açúcar refinado', esperado: 'mercearia' },
    { nome: 'farinha de trigo', esperado: 'mercearia' },
    { nome: 'leite condensado', esperado: 'laticinios' },
    { nome: 'creme de leite', esperado: 'laticinios' },
    { nome: 'requeijão', esperado: 'laticinios' },
    { nome: 'presunto', esperado: 'laticinios' },
    { nome: 'mortadela', esperado: 'laticinios' },
    { nome: 'linguiça', esperado: 'carnes' },
    { nome: 'salsicha', esperado: 'laticinios' },
    { nome: 'atum em lata', esperado: 'mercearia' },
    { nome: 'sardinha', esperado: 'carnes' },
    { nome: 'biscoito cream cracker', esperado: 'lanches-doces' },
    { nome: 'biscoito recheado', esperado: 'lanches-doces' },
    { nome: 'chocolate ao leite', esperado: 'lanches-doces' },
    { nome: 'balas e chicletes', esperado: 'lanches-doces' },
    { nome: 'BISC TORTINI CHOCOLATE 90GR', esperado: 'lanches-doces' },
    { nome: 'BALA MENTA PCT UN', esperado: 'lanches-doces' },
    { nome: 'chocolate em pó', esperado: 'mercearia' },
    { nome: 'batata doce', esperado: 'hortifruti' },
    { nome: 'AGUA SANIT BRILUX COMUM 1L', esperado: 'limpeza' },
    { nome: 'DETERG LIQ BRILUX COCO 500ML', esperado: 'limpeza' },
    { nome: 'LAVA ROUPA PO ALA FLOR LIS 400G', esperado: 'limpeza' },
    { nome: 'DESINF BRINORT FLORAL 2L', esperado: 'limpeza' },
    { nome: 'AMAC BRINORT NOVO AMANHECER 2L', esperado: 'limpeza' },
    { nome: 'AGUA OXIG ALYNE CR V40 100ML', esperado: 'higiene' },
    { nome: 'CR DENT COLGATE MPA 180GR', esperado: 'higiene' },
    { nome: 'SAB PALM NAT FRAMBOESA AMORA 85G', esperado: 'higiene' },
    { nome: 'APAR BARB PROBAK LV7PG5', esperado: 'higiene' },
    { nome: 'REFRESCO MID ABACAXI 20G', esperado: 'bebidas' },
    { nome: 'REFRESCO MID GRAVIOLA 20G', esperado: 'bebidas' },
    { nome: 'SELETA LEG QUERO 170G LT', esperado: 'mercearia' },
    { nome: 'MAC PARAF SEMOLA D BENTA 500G', esperado: 'mercearia' },
    { nome: 'DESCOLOR MARCIA CAMOMILA 50G', esperado: 'higiene' },
    { nome: 'PATE ODERICH PERU 100G LT', esperado: 'mercearia' },
    { nome: 'PRES PERU PERD FAT KG', esperado: 'laticinios' },
    { nome: 'Presunto de peito de peru', esperado: 'laticinios' },
    { nome: 'Presunto de peru fatiado', esperado: 'laticinios' },
    { nome: 'desinfetante', esperado: 'limpeza' },
    { nome: 'amaciante', esperado: 'limpeza' },
    { nome: 'esponja de aço', esperado: 'limpeza' },
    { nome: 'saco de lixo', esperado: 'limpeza' },
    { nome: 'papel higiênico', esperado: 'higiene' },
    { nome: 'guardanapo', esperado: 'higiene' },
    { nome: 'filtro de café', esperado: 'mercearia' },
    { nome: 'pilha AA', esperado: 'outros' },
    { nome: 'vela', esperado: 'outros' },
    { nome: 'fósforo', esperado: 'outros' },
    { nome: 'cerveja lata', esperado: 'bebidas' },
    { nome: 'refrigerante 2L', esperado: 'bebidas' },
    { nome: 'suco de uva', esperado: 'bebidas' },
    { nome: 'chá de camomila', esperado: 'bebidas' },
    { nome: 'água mineral', esperado: 'bebidas' },
    { nome: 'energético', esperado: 'bebidas' },
  ];

  describe('1. Categorização de itens do mundo real', () => {
    for (const item of itensDeTeste) {
      it(`"${item.nome}" -> ${item.esperado}`, () => {
        const resultado = categorizar(item.nome);
        console.log(`  "${item.nome}" => ${resultado.categoryId} (confianca: ${resultado.confianca}, pontuacoes: ${JSON.stringify(resultado.pontuacoes.slice(0, 3))})`);
        expect(resultado.categoryId).toBe(item.esperado);
      });
    }
  });

  describe('2. Auditoria do dicionário de tokens', () => {
    it('verifica tokens ausentes para itens comuns', () => {
      const tokensCandidatos = [
        'congelado', 'moida', 'preto', 'grosso', 'refinado',
        'espaguete', 'recheado', 'camomila', 'guardanapo',
        'mortadela', 'filtro', 'lata', 'prata', 'americana',
        'cereja', 'maça', 'maca', 'ipe', 'acucar',
      ];
      const ausentes = tokensCandidatos.filter((token) => !PONTUACOES_POR_TOKEN[token]);
      console.log('  Tokens ausentes:', ausentes);
    });

    it('verifica atribuições de token conflitantes', () => {
      const conflitos = Object.entries(PONTUACOES_POR_TOKEN)
        .filter(([, pontuacoes]) => pontuacoes.length >= 2)
        .filter(([, pontuacoes]) => {
          const maior = pontuacoes[0].pontuacao;
          const segunda = pontuacoes[1].pontuacao;
          return maior - segunda < 20; // pontuações próximas = ambíguo
        });
      console.log('  Tokens ambíguos (pontuações próximas):', conflitos.map(([token, pontuacoes]) => `${token}: ${pontuacoes.map((p) => `${p.categoryId}=${p.pontuacao}`).join(', ')}`));
    });

    it('verifica que as palavras de parada não bloqueiam tokens importantes', () => {
      const potencialmenteProblematicas = ['nao', 'sem', 'com'];
      const presentesNasParadas = potencialmenteProblematicas.filter((palavra) => PALAVRAS_DE_PARADA.has(palavra));
      console.log('  Palavras de parada potencialmente problemáticas:', presentesNasParadas);
    });
  });

  describe('3. Auditoria do dicionário de padrões', () => {
    it('verifica que não há padrões duplicados', () => {
      const cadeiasDePadrao = PADROES.map((entrada) => entrada.padrao.toString());
      const duplicados = cadeiasDePadrao.filter((padrao, indice) => cadeiasDePadrao.indexOf(padrao) !== indice);
      console.log('  Padrões duplicados:', duplicados);
      expect(duplicados).toHaveLength(0);
    });

    it('verifica padrões que podem casar amplamente demais', () => {
      const padroesAmplos = PADROES.filter((entrada) => {
        const cadeia = entrada.padrao.toString();
        return cadeia.includes('\\b') === false && cadeia.length < 15;
      });
      console.log('  Padrões potencialmente amplos:', padroesAmplos.map((entrada) => entrada.padrao.toString()));
    });

    it('testa a correspondência de padrões para itens-chave', () => {
      const verificacoesPrincipais = [
        { nome: 'leite em po', deveCasar: /leite\s*(em\s*)?po/i },
        { nome: 'agua sanitaria', deveCasar: /agua\s+sanitaria/i },
        { nome: 'sabao em po', deveCasar: /sabao\s*(em\s*)?po/i },
        { nome: 'cafe soluvel', deveCasar: /cafe\s+soluvel/i },
        { nome: 'papel higienico', deveCasar: /papel\s+higienico/i },
      ];
      for (const verificacao of verificacoesPrincipais) {
        const corresponde = verificacao.deveCasar.test(verificacao.nome);
        console.log(`  "${verificacao.nome}" corresponde ao padrão: ${corresponde}`);
        expect(corresponde).toBe(true);
      }
    });
  });

  describe('4. Auditoria do normalizador', () => {
    it('normaliza caracteres acentuados corretamente', () => {
      const verificacoes = [
        { entrada: 'água sanitária', esperado: 'agua sanitaria' },
        { entrada: 'sabão em pó', esperado: 'sabao em po' },
        { entrada: 'café solúvel', esperado: 'cafe soluvel' },
        { entrada: 'leite em pó', esperado: 'leite em po' },
        { entrada: 'óleo de soja', esperado: 'oleo de soja' },
        { entrada: 'açúcar refinado', esperado: 'acucar refinado' },
        { entrada: 'feijão preto', esperado: 'feijao preto' },
        { entrada: 'mussarela', esperado: 'mussarela' },
        { entrada: 'maçã', esperado: 'maca' },
      ];
      for (const verificacao of verificacoes) {
        const resultado = normalizarNome(verificacao.entrada);
        console.log(`  "${verificacao.entrada}" => "${resultado}"`);
        expect(resultado).toBe(verificacao.esperado);
      }
    });

    it('tokeniza corretamente', () => {
      const verificacoes = [
        { entrada: 'leite em pó', esperado: ['leite', 'em', 'po'] },
        { entrada: 'detergente ypê', esperado: ['detergente', 'ype'] },
        { entrada: 'biscoito cream cracker', esperado: ['biscoito', 'cream', 'cracker'] },
      ];
      for (const verificacao of verificacoes) {
        const resultado = tokenizar(verificacao.entrada);
        console.log(`  tokenizar("${verificacao.entrada}") => ${JSON.stringify(resultado)}`);
        expect(resultado).toEqual(verificacao.esperado);
      }
    });
  });

  describe('5. Auditoria de confiança e pontuação', () => {
    it('dá confiança alta para correspondências fortes', () => {
      const correspondenciasFortes = [
        { nome: 'detergente ypê', pontuacaoMinima: 80 },
        { nome: 'água sanitária', pontuacaoMinima: 80 },
        { nome: 'papel higiênico', pontuacaoMinima: 80 },
        { nome: 'arroz integral', pontuacaoMinima: 80 },
      ];
      for (const verificacao of correspondenciasFortes) {
        const resultado = categorizar(verificacao.nome);
        console.log(`  "${verificacao.nome}" => pontuacao: ${resultado.pontuacoes[0]?.pontuacao}, confianca: ${resultado.confianca}`);
        expect(resultado.pontuacoes[0]?.pontuacao).toBeGreaterThanOrEqual(verificacao.pontuacaoMinima);
      }
    });

    it('cai na categoria de reserva "outros" para itens desconhecidos', () => {
      const desconhecidos = ['pilha AA', 'vela', 'fósforo', 'item desconhecido xyz'];
      for (const nome of desconhecidos) {
        const resultado = categorizar(nome);
        console.log(`  "${nome}" => ${resultado.categoryId}`);
        expect(resultado.categoryId).toBe('outros');
      }
    });
  });

  describe('6. Casos reais da NFC-e (sprint 08)', () => {
    const casos: Array<{ nome: string; esperado: string }> = [
      { nome: 'Carne Com Osso', esperado: 'carnes' },
      { nome: 'Ling Fgo Aurora Emb Kg', esperado: 'carnes' },
      { nome: 'Linguiça de Frango', esperado: 'carnes' },
      { nome: 'Bisteca Bovina C Kg', esperado: 'carnes' },
      { nome: 'Frango Empanado', esperado: 'carnes' },
      { nome: 'Sardinha Crusoe', esperado: 'carnes' },
      { nome: 'Presunto Peru Perd Fat Kg', esperado: 'laticinios' },
      { nome: 'Mortadela', esperado: 'laticinios' },
      { nome: 'Salsicha', esperado: 'laticinios' },
      { nome: 'Bicarbonato Sodio Carm 30', esperado: 'mercearia' },
      { nome: 'Caldo Sazon Carne 32.5 g', esperado: 'mercearia' },
      { nome: 'Temp Sazon Floppy Marron 60 g', esperado: 'mercearia' },
      { nome: 'Composto Lact Dobon Vitaminado 400 g', esperado: 'laticinios' },
      { nome: 'Naftalina Rubi 40 g', esperado: 'limpeza' },
      { nome: 'Pastilha Ades Pato Floral Of Especial', esperado: 'limpeza' },
      { nome: 'Bombril', esperado: 'limpeza' },
      { nome: 'Beb Energ Monster The Doctor 473 ml', esperado: 'bebidas' },
      { nome: 'Apar Barb Probak Leve 7 Pague 5', esperado: 'higiene' },
      { nome: 'Prot Dia Carefree Prot Ab 15 un', esperado: 'higiene' },
      { nome: 'Haste Flex J J 75 un', esperado: 'higiene' },
      { nome: 'Talco Barla 140 g Fr', esperado: 'higiene' },
    ];

    it.each(casos)('$nome -> $esperado', ({ nome, esperado }) => {
      expect(categorizarParaId(nome)).toBe(esperado);
    });
  });
});
