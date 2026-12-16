import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  resolveProjectSampleType,
  sampleTypeNameKey,
  toSampleTypeNameKeys,
} from './resolve-project-sample-type';

const OWN_ID = '11111111-1111-4111-8111-111111111111';
const SHARED_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_PROJECT_ID = '33333333-3333-4333-8333-333333333333';
const UNKNOWN_ID = '44444444-4444-4444-8444-444444444444';

const rows = {
  [OWN_ID]: { id: OWN_ID, name: 'Blood', projectId: 'P1' },
  [SHARED_ID]: { id: SHARED_ID, name: 'Nasal Swab', projectId: null },
  [OTHER_PROJECT_ID]: { id: OTHER_PROJECT_ID, name: 'Soil', projectId: 'P2' },
};
// P1's own list, keyed by name key.
const p1ByName = {
  blood: rows[OWN_ID],
  'nasal swab': { id: 'p1-nasal', name: 'Nasal Swab', projectId: 'P1' },
};

const makeManager = () => {
  const params: Record<string, any> = {};
  const query: any = {
    where: jest.fn((_sql, p) => (Object.assign(params, p), query)),
    andWhere: jest.fn((_sql, p) => (Object.assign(params, p ?? {}), query)),
    orderBy: jest.fn(() => query),
    setParameter: jest.fn(() => query),
    getOne: jest.fn(async () =>
      params.projectId === 'P1' ? (p1ByName[params.key] ?? null) : null,
    ),
  };
  return {
    getRepository: () => ({
      findOne: jest.fn(async ({ where }) => rows[where.id] ?? null),
      createQueryBuilder: () => query,
    }),
  } as unknown as EntityManager;
};

describe('resolveProjectSampleType', () => {
  it('uses an id from the project as is', async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', OWN_ID),
    ).resolves.toBe(rows[OWN_ID]);
  });

  it("matches a shared type's id by name to the project's own type", async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', SHARED_ID),
    ).resolves.toEqual(p1ByName['nasal swab']);
  });

  it("rejects another project's type the project has no match for", async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', OTHER_PROJECT_ID),
    ).rejects.toThrow('Sample type "Soil" is not set up for this project');
  });

  it('matches a name ignoring case and surrounding spaces', async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', '  BLOOD '),
    ).resolves.toBe(rows[OWN_ID]);
  });

  it('does not match part of a name', async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', 'Blo'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an unknown id', async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', UNKNOWN_ID),
    ).rejects.toThrow('Sample type not found');
  });

  it('returns null when no sample type is given', async () => {
    await expect(
      resolveProjectSampleType(makeManager(), 'P1', undefined),
    ).resolves.toBeNull();
  });
});

describe('sample type name keys', () => {
  it('lowercases and trims', () => {
    expect(sampleTypeNameKey('  Drinking Water ')).toBe('drinking water');
  });

  it('accepts one name or an array, and keeps commas in names', () => {
    expect(toSampleTypeNameKeys(['Blood', ' soil'])).toEqual(['blood', 'soil']);
    expect(toSampleTypeNameKeys('Swab, nasal')).toEqual(['swab, nasal']);
    expect(toSampleTypeNameKeys(['Swab, nasal', 'Blood'])).toEqual([
      'swab, nasal',
      'blood',
    ]);
    expect(toSampleTypeNameKeys(undefined)).toEqual([]);
  });
});
