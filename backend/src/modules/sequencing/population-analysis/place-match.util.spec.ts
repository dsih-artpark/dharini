import {
  buildPlaceIndex,
  matchNcbiPlace,
  normalizePlaceName,
  PlaceRegionRow,
} from './place-match.util';

// Real LGD codes and regions-table names, so the aliases in place-aliases.ts
// attach exactly as they do in production.
const state = (lgdCode: string, name: string): PlaceRegionRow => ({
  lgdCode,
  name,
  regionType: 'state',
  stateLgd: null,
});
const district = (
  lgdCode: string,
  name: string,
  stateLgd: string,
): PlaceRegionRow => ({ lgdCode, name, regionType: 'district', stateLgd });

const index = buildPlaceIndex([
  state('27', 'Maharashtra'),
  state('21', 'Odisha'),
  state('29', 'Karnataka'),
  state('10', 'Bihar'),
  state('24', 'Gujarat'),
  state('23', 'Madhya Pradesh'),
  district('466', 'Ahilyanagar', '27'),
  district('490', 'Pune', '27'),
  district('487', 'Nashik', '27'),
  district('469', 'Chhatrapati Sambhajinagar', '27'),
  district('189', 'Aurangabad', '10'),
  district('344', 'Anugola', '21'),
  district('365', 'Mayurbhanj', '21'),
  district('535', 'Davanagere', '29'),
  district('540', 'Haveri', '29'),
  district('525', 'Bengaluru Urban', '29'),
  district('406', 'Guna', '23'),
]);

describe('normalizePlaceName', () => {
  it('ignores case, spaces, punctuation, "&" vs "and" and filler words', () => {
    expect(normalizePlaceName('Jammu & Kashmir')).toBe(
      normalizePlaceName('Jammu And Kashmir'),
    );
    expect(normalizePlaceName('Pune District')).toBe('pune');
    expect(normalizePlaceName(' Y.S.R. ')).toBe('ysr');
  });
});

describe('matchNcbiPlace', () => {
  it('places village + old district name on the district (alias)', () => {
    expect(matchNcbiPlace('India: Padhegaon, Ahmednagar', index)).toEqual({
      stateLgd: '27',
      districtLgd: '466',
      locality: 'Padhegaon',
      match: 'exact',
    });
  });

  it('uses the English name of an Odisha district (Angul → Anugola)', () => {
    expect(matchNcbiPlace('India: Tangiri, Angul', index)).toMatchObject({
      stateLgd: '21',
      districtLgd: '344',
      locality: 'Tangiri',
      match: 'exact',
    });
  });

  it('does not mistake a short village name for a district one letter away', () => {
    // "Gunat" is one letter from Guna (Madhya Pradesh); Pune is exact.
    expect(matchNcbiPlace('India: Gunat, Pune', index)).toMatchObject({
      stateLgd: '27',
      districtLgd: '490',
      locality: 'Gunat',
    });
  });

  it('accepts state + district without spaces after commas', () => {
    expect(matchNcbiPlace('India:Karnataka, Haveri', index)).toMatchObject({
      stateLgd: '29',
      districtLgd: '540',
      locality: null,
      match: 'exact',
    });
  });

  it('tags a one-letter spelling fix as approximate', () => {
    expect(matchNcbiPlace('India: Gujrat', index)).toEqual({
      stateLgd: '24',
      districtLgd: null,
      locality: null,
      match: 'approximate',
    });
    expect(matchNcbiPlace('India: Karnataka,Davangre', index)).toMatchObject({
      districtLgd: '535',
      match: 'approximate',
    });
  });

  it('gives the state only when no district is named', () => {
    expect(matchNcbiPlace('India: Karnataka, NDRI Bengaluru', index)).toEqual({
      stateLgd: '29',
      districtLgd: null,
      locality: 'NDRI Bengaluru',
      match: 'exact',
    });
  });

  it('uses the state to settle a district name found in two states', () => {
    expect(
      matchNcbiPlace('India: Maharashtra, Aurangabad', index),
    ).toMatchObject({ stateLgd: '27', districtLgd: '469' });
    expect(matchNcbiPlace('India: Bihar, Aurangabad', index)).toMatchObject({
      stateLgd: '10',
      districtLgd: '189',
    });
  });

  it('leaves the place unknown when an ambiguous district has no state', () => {
    expect(matchNcbiPlace('India: Aurangabad', index)).toEqual({
      stateLgd: null,
      districtLgd: null,
      locality: 'Aurangabad',
      match: 'none',
    });
  });

  it('finds nothing for "India" alone, other countries or empty text', () => {
    expect(matchNcbiPlace('India', index).match).toBe('none');
    expect(matchNcbiPlace('Bangladesh: Dhaka', index).match).toBe('none');
    expect(matchNcbiPlace(null, index).match).toBe('none');
    expect(matchNcbiPlace('  ', index).match).toBe('none');
  });

  it('keeps unmatched text as the locality even when nothing is found', () => {
    expect(matchNcbiPlace('India: Old Goa', index)).toEqual({
      stateLgd: null,
      districtLgd: null,
      locality: 'Old Goa',
      match: 'none',
    });
  });
});
