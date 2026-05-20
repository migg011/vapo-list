import { describe, it, expect } from 'vitest';
import { parseList } from './src/lib/parseSimpleList';
import { detectItemSegments } from './src/lib/detectItemSegments';

const run = (input: string) => {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`INPUT: ${JSON.stringify(input)}`);
  const items = parseList(input);
  console.log(`  parseList → ${JSON.stringify(items)}`);
  const seg = detectItemSegments(input);
  console.log(`  detectItemSegments → isMulti=${seg.isMulti}, confidence=${seg.confidence}, items=${seg.items.length}`);
  for (const si of seg.items) {
    console.log(`    segment "${si.raw}" → ${JSON.stringify(si.parsed)}`);
  }
  return { items, seg };
};

describe('Attack Vectors', () => {
  it('arroz 5kg 23,90', () => { run('arroz 5kg 23,90'); });
  it('bulk single line', () => { run('arroz 5kg 23,90\nfeijao 12,50\ncafe 18,00\nleite 4,50'); });
  it('mixed delimiters', () => { run('comprar: arroz, feijão, café; leite 4,50'); });
  it('price notation parenthetical', () => { run('Arroz R$ 23,90 (5kg)'); });
  it('brand 3 corações 500g', () => { run('café 3 corações 500g'); });
  it('nescau 2kg R$ 34,90', () => { run('Nescau 2kg R$ 34,90'); });
  it('água c/ gás 1,5L', () => { run('água c/ gás 1,5L'); });
  it('feijão carioca 1kg 8,90', () => { run('feijão carioca 1kg 8,90'); });
  it('URL', () => { run('http://example.com'); });
  it('visual markers', () => { run('* arroz 5kg\n- feijão 1kg\n✓ leite'); });
  it('parenthetical qty + price', () => { run('Arroz (2) R$10,00'); });
  it('leading garbage', () => { run(' sabão em pó 2kg '); });
  it('12x leite', () => { run('12x leite'); });
  it('space between qty and unit', () => { run('arroz 5 kg 20,00'); });
  it('ovos (12) R$ 15,00', () => { run('ovos (12) R$ 15,00'); });
  it('PÃO 20,00', () => { run('PÃO 20,00'); });
  it('just number 12', () => { run('12'); });
  it('just price 2,50', () => { run('2,50'); });
  it('just name detergente', () => { run('detergente'); });
  it('arroz tipo 1 5kg 23,90', () => { run('Arroz Tipo 1 5kg 23,90'); });
  it('leite integral 3L', () => { run('Leite Integral 3L'); });
  it('empty', () => { run(''); });
  it('whitespace', () => { run('  '); });
  it('newlines', () => { run(' \n\n '); });
  it('7 belo 2kg', () => { run('7 belo 2kg'); });
  it('café 3 corações 500g 18,50', () => { run('café 3 corações 500g 18,50'); });
  it('single-price single-line', () => { run('Arroz 23,50'); });
  it('two items with prices single-line', () => { run('arroz 3 4,99 macarrão 2 5,50'); });
  it('R$ without space', () => { run('arroz R$4,99 feijão R$5,50'); });
  it('mixed R$ with/without space', () => { run('arroz R$ 4,99 feijão R$5,50'); });
  it('multi-price same line', () => { run('arroz 4,99 feijão 6,50 óleo 8,90'); });
  it('whatsapp real full', () => { run('[x] 🍊 laranja 3 2,99\n' + '[ ] arroz 5kg 28,90\n' + '• café 500g 18,90'); });
});
