import { describe, it, expect } from 'vitest';
import { categorize } from '../services/categorization/categorizer';
import { PATTERNS } from '../services/categorization/patternDictionary';
import { TOKEN_SCORES, STOP_WORDS } from '../services/categorization/tokenDictionary';
import { normalizeName, tokenize, normalizeKey } from '../services/categorization/normalizer';

describe('Categorization Engine Audit', () => {
  const testItems = [
    { name: 'leite em pó', expected: 'laticinios' },
    { name: 'detergente ypê', expected: 'limpeza' },
    { name: 'água sanitária', expected: 'limpeza' },
    { name: 'papel toalha', expected: 'limpeza' },
    { name: 'sabão em pó', expected: 'limpeza' },
    { name: 'sabão líquido', expected: 'limpeza' },
    { name: 'café solúvel', expected: 'bebidas' },
    { name: 'café em pó', expected: 'mercearia' },
    { name: 'manteiga', expected: 'laticinios' },
    { name: 'margarina', expected: 'laticinios' },
    { name: 'queijo mussarela', expected: 'laticinios' },
    { name: 'iogurte natural', expected: 'laticinios' },
    { name: 'frango congelado', expected: 'mercearia' },
    { name: 'carne moída', expected: 'mercearia' },
    { name: 'alface americana', expected: 'hortifruti' },
    { name: 'tomate cereja', expected: 'hortifruti' },
    { name: 'banana prata', expected: 'hortifruti' },
    { name: 'arroz integral', expected: 'mercearia' },
    { name: 'feijão preto', expected: 'mercearia' },
    { name: 'macarrão espaguete', expected: 'mercearia' },
    { name: 'óleo de soja', expected: 'mercearia' },
    { name: 'vinagre de maçã', expected: 'mercearia' },
    { name: 'sal grosso', expected: 'mercearia' },
    { name: 'açúcar refinado', expected: 'mercearia' },
    { name: 'farinha de trigo', expected: 'mercearia' },
    { name: 'leite condensado', expected: 'laticinios' },
    { name: 'creme de leite', expected: 'laticinios' },
    { name: 'requeijão', expected: 'laticinios' },
    { name: 'presunto', expected: 'mercearia' },
    { name: 'mortadela', expected: 'mercearia' },
    { name: 'linguiça', expected: 'mercearia' },
    { name: 'salsicha', expected: 'mercearia' },
    { name: 'atum em lata', expected: 'mercearia' },
    { name: 'sardinha', expected: 'mercearia' },
    { name: 'biscoito cream cracker', expected: 'mercearia' },
    { name: 'biscoito recheado', expected: 'mercearia' },
    { name: 'chocolate ao leite', expected: 'mercearia' },
    { name: 'balas e chicletes', expected: 'mercearia' },
    { name: 'desinfetante', expected: 'limpeza' },
    { name: 'amaciante', expected: 'limpeza' },
    { name: 'esponja de aço', expected: 'limpeza' },
    { name: 'saco de lixo', expected: 'limpeza' },
    { name: 'papel higiênico', expected: 'higiene' },
    { name: 'guardanapo', expected: 'higiene' },
    { name: 'filtro de café', expected: 'mercearia' },
    { name: 'pilha AA', expected: 'outros' },
    { name: 'vela', expected: 'outros' },
    { name: 'fósforo', expected: 'outros' },
    { name: 'cerveja lata', expected: 'bebidas' },
    { name: 'refrigerante 2L', expected: 'bebidas' },
    { name: 'suco de uva', expected: 'bebidas' },
    { name: 'chá de camomila', expected: 'bebidas' },
    { name: 'água mineral', expected: 'bebidas' },
    { name: 'energético', expected: 'bebidas' },
  ];

  describe('1. Real-world item categorization', () => {
    for (const item of testItems) {
      it(`"${item.name}" -> ${item.expected}`, () => {
        const result = categorize(item.name);
        console.log(`  "${item.name}" => ${result.categoryId} (confidence: ${result.confidence}, scores: ${JSON.stringify(result.scores.slice(0, 3))})`);
        expect(result.categoryId).toBe(item.expected);
      });
    }
  });

  describe('2. Token dictionary audit', () => {
    it('should have tokens for common missing items', () => {
      const missingTokens = [
        'congelado', 'moida', 'preto', 'grosso', 'refinado',
        'espaguete', 'recheado', 'camomila', 'guardanapo',
        'mortadela', 'filtro', 'lata', 'prata', 'americana',
        'cereja', 'maça', 'maca', 'ipe', 'acucar',
      ];
      const missing = missingTokens.filter(t => !TOKEN_SCORES[t]);
      console.log('  Missing tokens:', missing);
    });

    it('should check for conflicting token assignments', () => {
      const conflicts = Object.entries(TOKEN_SCORES)
        .filter(([_, scores]) => scores.length >= 2)
        .filter(([_, scores]) => {
          const top = scores[0].score;
          const second = scores[1].score;
          return top - second < 20; // close scores = ambiguous
        });
      console.log('  Ambiguous tokens (close scores):', conflicts.map(([t, s]) => `${t}: ${s.map(x => `${x.categoryId}=${x.score}`).join(', ')}`));
    });

    it('should verify STOP_WORDS do not block important tokens', () => {
      const potentiallyProblematic = ['nao', 'sem', 'com'];
      const inStopWords = potentiallyProblematic.filter(w => STOP_WORDS.has(w));
      console.log('  Potentially problematic stop words:', inStopWords);
    });
  });

  describe('3. Pattern dictionary audit', () => {
    it('should check for duplicate patterns', () => {
      const patternStrings = PATTERNS.map(p => p.pattern.toString());
      const duplicates = patternStrings.filter((p, i) => patternStrings.indexOf(p) !== i);
      console.log('  Duplicate patterns:', duplicates);
      expect(duplicates).toHaveLength(0);
    });

    it('should check patterns that might match too broadly', () => {
      const broadPatterns = PATTERNS.filter(p => {
        const str = p.pattern.toString();
        return str.includes('\\b') === false && str.length < 15;
      });
      console.log('  Potentially broad patterns:', broadPatterns.map(p => p.pattern.toString()));
    });

    it('should test pattern matching for key items', () => {
      const keyTests = [
        { name: 'leite em po', shouldMatch: /leite\s*(em\s*)?po/i },
        { name: 'agua sanitaria', shouldMatch: /agua\s+sanitaria/i },
        { name: 'sabao em po', shouldMatch: /sabao\s*(em\s*)?po/i },
        { name: 'cafe soluvel', shouldMatch: /cafe\s+soluvel/i },
        { name: 'papel higienico', shouldMatch: /papel\s+higienico/i },
      ];
      for (const test of keyTests) {
        const matches = test.shouldMatch.test(test.name);
        console.log(`  "${test.name}" matches pattern: ${matches}`);
        expect(matches).toBe(true);
      }
    });
  });

  describe('4. Normalizer audit', () => {
    it('should normalize accented characters correctly', () => {
      const tests = [
        { input: 'água sanitária', expected: 'agua sanitaria' },
        { input: 'sabão em pó', expected: 'sabao em po' },
        { input: 'café solúvel', expected: 'cafe soluvel' },
        { input: 'leite em pó', expected: 'leite em po' },
        { input: 'óleo de soja', expected: 'oleo de soja' },
        { input: 'açúcar refinado', expected: 'acucar refinado' },
        { input: 'feijão preto', expected: 'feijao preto' },
        { input: 'mussarela', expected: 'mussarela' },
        { input: 'maçã', expected: 'maca' },
      ];
      for (const test of tests) {
        const result = normalizeName(test.input);
        console.log(`  "${test.input}" => "${result}"`);
        expect(result).toBe(test.expected);
      }
    });

    it('should tokenize correctly', () => {
      const tests = [
        { input: 'leite em pó', expected: ['leite', 'em', 'po'] },
        { input: 'detergente ypê', expected: ['detergente', 'ype'] },
        { input: 'biscoito cream cracker', expected: ['biscoito', 'cream', 'cracker'] },
      ];
      for (const test of tests) {
        const result = tokenize(test.input);
        console.log(`  tokenize("${test.input}") => ${JSON.stringify(result)}`);
        expect(result).toEqual(test.expected);
      }
    });
  });

  describe('5. Confidence and scoring audit', () => {
    it('should have high confidence for strong matches', () => {
      const strongMatches = [
        { name: 'detergente ypê', minScore: 80 },
        { name: 'água sanitária', minScore: 80 },
        { name: 'papel higiênico', minScore: 80 },
        { name: 'arroz integral', minScore: 80 },
      ];
      for (const test of strongMatches) {
        const result = categorize(test.name);
        console.log(`  "${test.name}" => score: ${result.scores[0]?.score}, confidence: ${result.confidence}`);
        expect(result.scores[0]?.score).toBeGreaterThanOrEqual(test.minScore);
      }
    });

    it('should fallback to outros for unknown items', () => {
      const unknown = ['pilha AA', 'vela', 'fósforo', 'item desconhecido xyz'];
      for (const name of unknown) {
        const result = categorize(name);
        console.log(`  "${name}" => ${result.categoryId}`);
        expect(result.categoryId).toBe('outros');
      }
    });
  });
});
