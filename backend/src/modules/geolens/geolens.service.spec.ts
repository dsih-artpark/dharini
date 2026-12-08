import { GeoLensService } from './geolens.service';

describe('GeoLensService.getSites', () => {
  const siteRows = [
    { id: 's1', name: 'Site 1', lat: 13.1, lng: 77.5, state: 'Karnataka' },
  ];
  const member = { isSystem: false, projectIds: ['p1', 'p2'] };
  const superAdmin = { isSystem: true, projectIds: [] };

  const build = (tenant: object, workspaceProjectIds: string[] = []) => {
    const siteRepo = { query: jest.fn().mockResolvedValue(siteRows) };
    const projectRepo = {
      find: jest
        .fn()
        .mockResolvedValue(workspaceProjectIds.map((id) => ({ id }))),
    };
    const tenantScopeService = {
      forUser: jest.fn().mockResolvedValue(tenant),
    };
    const unused = {} as any;
    const service = new GeoLensService(
      unused, // wetlands
      unused, // poultry farms
      unused, // water boundaries
      unused, // cattle markets
      unused, // livestock census
      siteRepo as any,
      unused, // diseases
      projectRepo as any,
      tenantScopeService as any,
    );
    return { service, siteRepo, projectRepo };
  };

  it('without a workspace, returns the sites of every reachable project', async () => {
    const { service, siteRepo, projectRepo } = build(member);

    await expect(service.getSites({})).resolves.toHaveLength(1);
    expect(projectRepo.find).not.toHaveBeenCalled();
    expect(siteRepo.query.mock.calls[0][1]).toEqual([['p1', 'p2']]);
  });

  it('narrows to the reachable projects of the selected workspace', async () => {
    const { service, siteRepo, projectRepo } = build(member, ['p2', 'p3']);

    await service.getSites({}, 'ws-1');

    expect(projectRepo.find).toHaveBeenCalledWith({
      where: { workspace: { id: 'ws-1' } },
      select: ['id'],
    });
    expect(siteRepo.query.mock.calls[0][1]).toEqual([['p2']]);
  });

  it('returns nothing for a workspace the caller has no projects in', async () => {
    const { service, siteRepo } = build(member, ['p9']);

    await expect(service.getSites({}, 'ws-other')).resolves.toEqual([]);
    expect(siteRepo.query).not.toHaveBeenCalled();
  });

  it('gives a super-admin every project in the selected workspace', async () => {
    const { service, siteRepo } = build(superAdmin, ['p3', 'p4']);

    await service.getSites({}, 'ws-1');

    const [sql, params] = siteRepo.query.mock.calls[0];
    expect(sql).toContain('WHERE s."projectId" = ANY($1::text[])');
    expect(params).toEqual([['p3', 'p4']]);
  });

  it('gives a super-admin every site when no workspace is selected', async () => {
    const { service, siteRepo } = build(superAdmin);

    await service.getSites({});

    const [sql, params] = siteRepo.query.mock.calls[0];
    expect(sql).not.toContain('WHERE');
    expect(params).toEqual([]);
  });
});

describe('GeoLensService.getLivestockCensus', () => {
  // pg returns SUM(integer) as a bigint string
  const row = (district: string, species: string, total: string) => ({
    censusYear: 2019,
    lgdStateCode: '1',
    stateName: 'JAMMU AND KASHMIR',
    lgdDistrictCode: district,
    districtName: `District ${district}`,
    // Only district 1 has an area loaded
    areaSqKm: district === '1' ? 2729.185 : null,
    areaNote: null,
    species,
    total,
    rural: '7',
    urban: '3',
    male: '4',
    female: '6',
  });

  const build = (rows: object[]) => {
    const censusRepo = { query: jest.fn().mockResolvedValue(rows) };
    const unused = {} as any;
    const service = new GeoLensService(
      unused, // wetlands
      unused, // poultry farms
      unused, // water boundaries
      unused, // cattle markets
      censusRepo as any,
      unused, // sites
      unused, // diseases
      unused, // projects
      unused, // tenant scope
    );
    return { service, censusRepo };
  };

  it('groups the species rows under one entry per district, as numbers', async () => {
    const { service } = build([
      row('1', 'cattle', '10'),
      row('1', 'goat', '10'),
      row('2', 'cattle', '10'),
    ]);

    const result = await service.getLivestockCensus();

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      censusYear: 2019,
      lgdStateCode: '1',
      stateName: 'JAMMU AND KASHMIR',
      lgdDistrictCode: '1',
      districtName: 'District 1',
      areaSqKm: 2729.185,
      areaNote: null,
      species: {
        cattle: { total: 10, rural: 7, urban: 3, male: 4, female: 6 },
        goat: { total: 10, rural: 7, urban: 3, male: 4, female: 6 },
      },
    });
    expect(Object.keys(result[1].species)).toEqual(['cattle']);
    expect(result[1].areaSqKm).toBeNull();
  });

  it('reads only the latest census year loaded', async () => {
    const { service, censusRepo } = build([]);

    await expect(service.getLivestockCensus()).resolves.toEqual([]);
    expect(censusRepo.query.mock.calls[0][0]).toContain(
      'SELECT MAX("censusYear") FROM bio_livestock_census',
    );
  });
});
