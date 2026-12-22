import { ForbiddenException } from '@nestjs/common';
import { Scope } from 'src/common/enums/scope.enum';
import { LabSamplesSearchService } from './lab-samples-search.service';

const sample = (barcode: string, extra: Record<string, unknown> = {}) => ({
  id: `id-${barcode}`,
  barcode,
  sampleCode: null,
  sampleStatus: 'test-report-generated',
  discardedAt: null,
  collectedAt: new Date('2024-06-14T06:00:00Z'),
  diseases: [{ name: 'LSD' }],
  site: {
    name: 'Farm 1',
    location: {
      coordinates: { type: 'Point', coordinates: [73.8, 18.5] },
      region: {
        id: 'district_1',
        name: 'Pune',
        regionType: 'district',
        parentRegion: {
          id: 'state_27',
          name: 'Maharashtra',
          regionType: 'state',
        },
      },
    },
  },
  ...extra,
});

describe('LabSamplesSearchService.matchByIds', () => {
  let rows: unknown[];
  let tenant: { scope: Scope; teamIds: string[] };
  let query: Record<string, jest.Mock>;
  let assertCanReachProject: jest.Mock;
  let service: LabSamplesSearchService;

  beforeEach(() => {
    rows = [];
    tenant = { scope: Scope.Project, teamIds: [] };
    query = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn(async () => rows),
    };
    assertCanReachProject = jest.fn();
    service = new LabSamplesSearchService(
      { createQueryBuilder: () => query } as any,
      { assertCanReachProject, forUser: async () => tenant } as any,
    );
  });

  const match = (...ids: string[]) => service.matchByIds({}, 'P1', ids);

  it('returns a sample with its place, ignoring case, and leaves out unknown IDs', async () => {
    rows = [sample('QA-001')];
    expect(await match('qa-001', 'NOPE')).toEqual([
      {
        sampleId: 'qa-001',
        barcode: 'QA-001',
        sample: expect.objectContaining({
          labTestId: 'id-QA-001',
          stateId: 'state_27',
          stateName: 'Maharashtra',
          districtId: 'district_1',
          districtName: 'Pune',
          latitude: 18.5,
          longitude: 73.8,
        }),
      },
    ]);
  });

  it('matches by sample code too', async () => {
    rows = [sample('QA-001', { sampleCode: 'SC-9' })];
    expect((await match('sc-9'))[0].sample?.labTestId).toBe('id-QA-001');
  });

  it('prefers the barcode written exactly like the ID', async () => {
    rows = [sample('ab-1'), sample('AB-1')];
    expect((await match('AB-1'))[0].barcode).toBe('AB-1');
    expect((await match('ab-1'))[0].barcode).toBe('ab-1');
  });

  it.each([
    ['still in the lab', { sampleStatus: 'extracted' }],
    ['discarded', { discardedAt: new Date() }],
  ])('says a sample %s was found, without its details', async (_, extra) => {
    rows = [sample('QA-001', extra)];
    expect(await match('QA-001')).toEqual([
      { sampleId: 'QA-001', barcode: 'QA-001', sample: null },
    ]);
  });

  it('refuses a project the caller cannot reach, before any query', async () => {
    assertCanReachProject.mockRejectedValue(new ForbiddenException());
    await expect(match('QA-001')).rejects.toThrow(ForbiddenException);
    expect(query.getMany).not.toHaveBeenCalled();
  });

  it("finds a sample of the project that belongs to another team than the caller's", async () => {
    tenant = { scope: Scope.Team, teamIds: ['T2'] };
    rows = [sample('QA-001', { teamId: 'T1' })];
    expect((await match('QA-001'))[0].sample?.labTestId).toBe('id-QA-001');
    expect(query.where).toHaveBeenCalledWith('sample.projectId = :projectId', {
      projectId: 'P1',
    });
    const conditions = query.andWhere.mock.calls.map(([sql]) => sql);
    expect(conditions.join(' ')).not.toMatch(/team/i);
  });

  it('throws when the lookup fails instead of answering "not found"', async () => {
    query.getMany.mockRejectedValue(new Error('db down'));
    await expect(match('QA-001')).rejects.toThrow('db down');
  });
});
