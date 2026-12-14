import {
  buildComparison,
  ComparisonVariantRow,
  variantType,
} from './comparison.util';

const row = (
  jobId: string,
  pos: number,
  ref: string,
  alt: string,
  extra: Partial<ComparisonVariantRow> = {},
): ComparisonVariantRow => ({
  jobId,
  chrom: 'NC_003027.1',
  pos,
  ref,
  alt,
  effect: 'missense_variant',
  impact: 'MODERATE',
  gene: 'LSDV005',
  hgvsP: 'p.Ala1Thr',
  ...extra,
});

describe('variantType', () => {
  it('names a change by its length like the web VCF parser', () => {
    expect(variantType('A', 'G')).toBe('snp');
    expect(variantType('GA', 'G')).toBe('del');
    expect(variantType('G', 'GA')).toBe('ins');
    expect(variantType('AC', 'GT')).toBe('mnp');
  });
});

describe('buildComparison', () => {
  const jobs = ['a', 'b', 'c'];
  const rows: ComparisonVariantRow[] = [
    row('a', 100, 'A', 'G'),
    row('b', 100, 'A', 'G'),
    row('c', 100, 'A', 'G'),
    row('a', 200, 'GA', 'G', {
      effect: 'frameshift_variant&stop_gained',
      impact: 'HIGH',
      gene: 'LSDV047',
    }),
    row('b', 200, 'GA', 'G'),
    row('c', 300, 'C', 'T', { impact: 'LOW', effect: 'synonymous_variant' }),
    // Same position, different change: a different mutation.
    row('c', 100, 'A', 'T'),
  ];
  const result = buildComparison(jobs, rows);
  const byKey = Object.fromEntries(result.mutations.map((m) => [m.key, m]));

  it('keys mutations by CHROM:POS:REF>ALT and sorts them by position', () => {
    expect(result.mutations.map((m) => m.key)).toEqual([
      'NC_003027.1:100:A>G',
      'NC_003027.1:100:A>T',
      'NC_003027.1:200:GA>G',
      'NC_003027.1:300:C>T',
    ]);
  });

  it('lists carriers in selection order and classifies by count', () => {
    expect(byKey['NC_003027.1:100:A>G']).toMatchObject({
      count: 3,
      freq: 1,
      class: 'core',
      carriers: ['a', 'b', 'c'],
    });
    expect(byKey['NC_003027.1:200:GA>G']).toMatchObject({
      count: 2,
      freq: 0.667,
      class: 'shared',
      carriers: ['a', 'b'],
    });
    expect(byKey['NC_003027.1:300:C>T']).toMatchObject({
      count: 1,
      class: 'singleton',
      carriers: ['c'],
    });
  });

  it('takes the annotation from the first run and splits combined effects', () => {
    expect(byKey['NC_003027.1:200:GA>G']).toMatchObject({
      type: 'del',
      impact: 'HIGH',
      gene: 'LSDV047',
      effects: ['frameshift_variant', 'stop_gained'],
    });
  });

  it('counts mutations and singletons per run', () => {
    expect(result.perRun).toEqual({
      a: { total: 2, unique: 0 },
      b: { total: 2, unique: 0 },
      c: { total: 3, unique: 2 },
    });
  });

  it('orders impacts by severity, only those found', () => {
    expect(result.impacts).toEqual(['HIGH', 'MODERATE', 'LOW']);
  });

  it('ignores rows of unselected runs, incomplete rows and repeats', () => {
    const r = buildComparison(
      ['a', 'b'],
      [
        row('a', 100, 'A', 'G'),
        row('a', 100, 'A', 'G'),
        row('x', 100, 'A', 'G'),
        row('b', 5, 'A', 'G', { pos: null }),
      ],
    );
    expect(r.mutations).toHaveLength(1);
    expect(r.mutations[0]).toMatchObject({ count: 1, carriers: ['a'] });
    expect(r.perRun).toEqual({
      a: { total: 1, unique: 1 },
      b: { total: 0, unique: 0 },
    });
  });
});
