/**
 * Places an NCBI sample on Dharini's map by matching its GenBank
 * geo_loc_name text ("India: Padhegaon, Ahmednagar") to state and district
 * LGD codes from the `regions` table. Kept pure (the caller passes the
 * region rows in) so the rules can be unit tested without a database.
 *
 * Rules, in order:
 *  - Only Indian places are matched; anything else is 'none'.
 *  - Exact names win: the regions table name or a known other name
 *    (place-aliases.ts), ignoring case, spaces and punctuation.
 *  - When nothing matches exactly, a name one letter away is accepted
 *    ("Gujrat" → Gujarat) and the result is tagged 'approximate'.
 *  - A district name found in two states (Aurangabad) only counts when the
 *    text also names the state; otherwise the place stays unknown.
 *  - Parts that name no state or district (usually the village) are kept
 *    as the locality, for display only.
 */
import { DISTRICT_ALIASES, STATE_ALIASES } from './place-aliases';

export type PlaceMatchQuality = 'exact' | 'approximate' | 'none';

export interface PlaceRegionRow {
  lgdCode: string;
  name: string;
  regionType: 'state' | 'district';
  /** For a district, its state's LGD code. */
  stateLgd: string | null;
}

export interface PlaceMatchResult {
  stateLgd: string | null;
  districtLgd: string | null;
  locality: string | null;
  match: PlaceMatchQuality;
}

interface DistrictRef {
  lgd: string;
  stateLgd: string;
}

export interface PlaceIndex {
  states: Map<string, Set<string>>;
  districts: Map<string, DistrictRef[]>;
}

// Words that qualify a place rather than name it ("Pune district").
const FILLER_WORDS =
  /\b(district|dist|taluka|taluk|tehsil|block|village|state|ut)\b\.?/gi;

/** 'Jammu & Kashmir' and 'Jammu And Kashmir' → 'jammuandkashmir'. */
export function normalizePlaceName(value: string): string {
  return value
    .normalize('NFD')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(FILLER_WORDS, ' ')
    .replace(/[^a-z0-9]/g, '');
}

export function buildPlaceIndex(rows: PlaceRegionRow[]): PlaceIndex {
  const states = new Map<string, Set<string>>();
  const districts = new Map<string, DistrictRef[]>();
  const addState = (name: string, lgd: string) => {
    const key = normalizePlaceName(name);
    if (!key) return;
    const set = states.get(key) ?? new Set<string>();
    set.add(lgd);
    states.set(key, set);
  };
  const addDistrict = (name: string, ref: DistrictRef) => {
    const key = normalizePlaceName(name);
    if (!key) return;
    const list = districts.get(key) ?? [];
    if (!list.some((d) => d.lgd === ref.lgd)) list.push(ref);
    districts.set(key, list);
  };

  for (const row of rows) {
    if (row.regionType === 'state') {
      addState(row.name, row.lgdCode);
      for (const alias of STATE_ALIASES[row.lgdCode] ?? [])
        addState(alias, row.lgdCode);
    } else if (row.stateLgd) {
      const ref = { lgd: row.lgdCode, stateLgd: row.stateLgd };
      addDistrict(row.name, ref);
      for (const alias of DISTRICT_ALIASES[row.lgdCode] ?? [])
        addDistrict(alias, ref);
    }
  }
  return { states, districts };
}

/** Levenshtein distance, giving up (returning limit + 1) once it exceeds `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
}

// Short names are too easy to hit by accident ("Gunat" is one letter from
// "Guna"), so the one-letter tolerance only applies from 5 letters up.
const FUZZY_MIN_LENGTH = 5;

function fuzzyKeys<T>(map: Map<string, T>, key: string): string[] {
  if (key.length < FUZZY_MIN_LENGTH) return [];
  return [...map.keys()].filter(
    (name) =>
      name.length >= FUZZY_MIN_LENGTH && editDistance(name, key, 1) <= 1,
  );
}

const NO_PLACE: PlaceMatchResult = {
  stateLgd: null,
  districtLgd: null,
  locality: null,
  match: 'none',
};

/** Splits "India: Padhegaon, Ahmednagar" into country and the place parts. */
function splitGeoLocName(text: string): { country: string; parts: string[] } {
  const colon = text.indexOf(':');
  const country = colon < 0 ? text : text.slice(0, colon);
  const rest = colon < 0 ? '' : text.slice(colon + 1);
  const parts = rest
    .split(/[,;]/)
    .map((p) => p.trim())
    .filter(Boolean);
  return { country: country.trim(), parts };
}

export function matchNcbiPlace(
  geoLocName: string | null | undefined,
  index: PlaceIndex,
): PlaceMatchResult {
  const text = geoLocName?.trim();
  if (!text) return { ...NO_PLACE };
  const { country, parts } = splitGeoLocName(text);
  if (normalizePlaceName(country) !== 'india') return { ...NO_PLACE };

  const keys = parts.map(normalizePlaceName);
  const used = new Set<number>();
  let approximate = false;

  // States: exact first, then one letter away.
  const stateHits = new Map<number, Set<string>>();
  keys.forEach((key, i) => {
    const hit = index.states.get(key);
    if (hit) stateHits.set(i, hit);
  });
  if (!stateHits.size) {
    keys.forEach((key, i) => {
      const lgds = new Set(
        fuzzyKeys(index.states, key).flatMap((k) => [
          ...(index.states.get(k) ?? []),
        ]),
      );
      if (lgds.size) {
        stateHits.set(i, lgds);
        approximate = true;
      }
    });
  }
  const states = new Set<string>();
  for (const [i, lgds] of stateHits) {
    used.add(i);
    lgds.forEach((lgd) => states.add(lgd));
  }
  const inStates = (d: DistrictRef) => !states.size || states.has(d.stateLgd);

  // Districts: exact first, then one letter away, within the named state(s).
  const districtHits = new Map<number, DistrictRef[]>();
  keys.forEach((key, i) => {
    if (used.has(i)) return;
    const refs = (index.districts.get(key) ?? []).filter(inStates);
    if (refs.length) districtHits.set(i, refs);
  });
  let districtApproximate = false;
  if (!districtHits.size) {
    keys.forEach((key, i) => {
      if (used.has(i)) return;
      const refs = fuzzyKeys(index.districts, key)
        .flatMap((k) => index.districts.get(k) ?? [])
        .filter(inStates);
      if (refs.length) {
        districtHits.set(i, refs);
        districtApproximate = true;
      }
    });
  }
  const candidates = new Map<string, DistrictRef>();
  for (const refs of districtHits.values())
    for (const ref of refs) candidates.set(ref.lgd, ref);

  let stateLgd: string | null = states.size === 1 ? [...states][0] : null;
  let districtLgd: string | null = null;
  if (candidates.size === 1) {
    const only = [...candidates.values()][0];
    districtLgd = only.lgd;
    stateLgd = only.stateLgd;
    approximate = approximate || districtApproximate;
    districtHits.forEach((_, i) => used.add(i));
  } else if (candidates.size > 1) {
    // The ambiguous name stays in the locality text, so it is still shown.
    // Several districts fit: keep the state only if they all agree on it.
    const candidateStates = new Set(
      [...candidates.values()].map((d) => d.stateLgd),
    );
    if (!stateLgd && candidateStates.size === 1)
      stateLgd = [...candidateStates][0];
  }

  const locality = parts.filter((_, i) => !used.has(i)).join(', ') || null;
  if (!stateLgd) return { ...NO_PLACE, locality };
  return {
    stateLgd,
    districtLgd,
    locality,
    match: approximate ? 'approximate' : 'exact',
  };
}
