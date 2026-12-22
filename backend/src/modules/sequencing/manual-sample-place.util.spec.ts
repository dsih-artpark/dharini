import { manualPlaceText } from './manual-sample-place.util';
import {
  buildPlaceIndex,
  matchNcbiPlace,
} from './population-analysis/place-match.util';

describe('manualPlaceText', () => {
  it('writes district, state and point the way NCBI writes a place', () => {
    expect(
      manualPlaceText({
        districtName: 'Pune',
        stateName: 'Maharashtra',
        latitude: 18.5204,
        longitude: 73.8567,
      }),
    ).toBe('India: Pune, Maharashtra, 18.5204 N 73.8567 E');
  });

  it('writes south and west for negative coordinates', () => {
    expect(manualPlaceText({ latitude: -12.9, longitude: -45.1 })).toBe(
      'India: 12.9 S 45.1 W',
    );
  });

  it('leaves out what was not picked, and is null when nothing was', () => {
    expect(manualPlaceText({ stateName: 'Maharashtra' })).toBe(
      'India: Maharashtra',
    );
    expect(manualPlaceText({ latitude: 18.5 })).toBeNull();
    expect(manualPlaceText({})).toBeNull();
  });

  // The text only helps if Population analysis reads it back.
  it('is placed by the Population analysis matcher, the point kept as text', () => {
    const index = buildPlaceIndex([
      {
        lgdCode: '27',
        name: 'Maharashtra',
        regionType: 'state',
        stateLgd: null,
      },
      { lgdCode: '490', name: 'Pune', regionType: 'district', stateLgd: '27' },
    ]);
    const text = manualPlaceText({
      districtName: 'Pune',
      stateName: 'Maharashtra',
      latitude: 18.5204,
      longitude: 73.8567,
    });

    expect(matchNcbiPlace(text, index)).toEqual({
      stateLgd: '27',
      districtLgd: '490',
      locality: '18.5204 N 73.8567 E',
      match: 'exact',
    });
  });
});
