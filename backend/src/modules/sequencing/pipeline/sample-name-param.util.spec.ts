import {
  toPipelineSampleName,
  withSampleNameParam,
} from './sample-name-param.util';

describe('toPipelineSampleName', () => {
  it('keeps letters, digits, dot, underscore and hyphen as they are', () => {
    expect(toPipelineSampleName('PP488411.1')).toBe('PP488411.1');
    expect(toPipelineSampleName('SMP-2026_020')).toBe('SMP-2026_020');
  });

  it('trims, then replaces every other character with an underscore', () => {
    expect(toPipelineSampleName('  SMP 001/A  ')).toBe('SMP_001_A');
  });

  it('cuts the name to 64 characters', () => {
    expect(toPipelineSampleName('A'.repeat(80))).toBe('A'.repeat(64));
  });
});

describe('withSampleNameParam', () => {
  const declaring = { type: 'object', properties: { sample_name: {} } };

  it('adds sample_name next to the other params when the schema declares it', () => {
    expect(withSampleNameParam({ mincov: 5 }, declaring, 'BARCODE-1')).toEqual({
      mincov: 5,
      sample_name: 'BARCODE-1',
    });
  });

  it('creates params when none were supplied', () => {
    expect(withSampleNameParam(undefined, declaring, 'BARCODE-1')).toEqual({
      sample_name: 'BARCODE-1',
    });
  });

  it('leaves params untouched when the schema does not declare sample_name', () => {
    const params = { mincov: 5 };
    expect(
      withSampleNameParam(params, { properties: { mincov: {} } }, 'B-1'),
    ).toBe(params);
    expect(withSampleNameParam(undefined, undefined, 'B-1')).toBeUndefined();
  });

  it('leaves params untouched when there is no usable Sample ID', () => {
    expect(withSampleNameParam(undefined, declaring, null)).toBeUndefined();
    expect(withSampleNameParam(undefined, declaring, '   ')).toBeUndefined();
  });
});
