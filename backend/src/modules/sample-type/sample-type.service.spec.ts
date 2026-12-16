import { ForbiddenException } from '@nestjs/common';
import { TenantScopeService } from 'src/common/authorization/tenant-scope.service';
import { Project } from 'src/entities/project.entity';
import { User } from 'src/entities/user.entity';
import { SampleTypeService } from './sample-type.service';

const project = {
  id: 'P1',
  workspaceId: 'W1',
  projectAdmins: [{ id: 'listed-admin' }],
  surveillanceTypes: [],
  diseases: [],
} as unknown as Project;

// Role rows as JwtStrategy loads them onto req.user.
const role = (scope: string, extra: Record<string, unknown> = {}) => ({
  role: { scope, permissions: [] },
  ...extra,
});
const user = (id: string, roles: unknown[] = []) =>
  ({ id, roles }) as unknown as User;

const makeService = () => {
  const projectRepository = { findOne: jest.fn(async () => project) };
  const service = new SampleTypeService(
    {} as any,
    {} as any,
    projectRepository as any,
    new TenantScopeService(projectRepository as any),
  );
  return service;
};

describe('SampleTypeService.canManage', () => {
  const service = makeService();

  it("allows someone on the project's admin list", () => {
    expect(service.canManage(user('listed-admin'), project)).toBe(true);
  });

  it('allows a project-level role on this project', () => {
    expect(
      service.canManage(
        user('viewer', [role('project', { project: 'P1' })]),
        project,
      ),
    ).toBe(true);
  });

  it("allows an admin of the project's workspace", () => {
    expect(
      service.canManage(
        user('ws-admin', [
          {
            role: {
              scope: 'workspace',
              name: 'workspace-admin',
              permissions: [{ action: 'manage', subject: 'project' }],
            },
            workspace: { id: 'W1' },
          },
        ]),
        project,
      ),
    ).toBe(true);
  });

  it('allows a super admin', () => {
    expect(service.canManage(user('root', [role('system')]), project)).toBe(
      true,
    );
  });

  it("refuses another project's admin", () => {
    expect(
      service.canManage(
        user('other', [role('project', { project: 'P2' })]),
        project,
      ),
    ).toBe(false);
  });

  it('refuses a collector', () => {
    expect(
      service.canManage(
        user('collector', [role('team', { project: 'P1', team: 'T1' })]),
        project,
      ),
    ).toBe(false);
  });

  it('refuses changes from someone who cannot manage', async () => {
    await expect(
      service.createForProject(
        'P1',
        { name: 'Blood', surveillanceType: 'x' },
        user('collector'),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('SampleTypeService import', () => {
  const admin = user('listed-admin');

  // A project with these diseases that already has these sample types.
  const makeImportService = (diseases: string[], existing: string[] = []) => {
    const importProject = {
      ...project,
      diseases: diseases.map((shortName) => ({ shortName })),
    };
    const sampleTypeRepository = {
      find: jest.fn(async () => existing.map((name) => ({ name }))),
      create: jest.fn((row) => row),
      save: jest.fn(async (rows) => rows),
    };
    const surveillanceTypeRepository = {
      find: jest.fn(async () => [
        { id: 'env', name: 'Environmental' },
        { id: 'cli', name: 'Clinical' },
      ]),
    };
    const projectRepository = { findOne: jest.fn(async () => importProject) };
    const service = new SampleTypeService(
      sampleTypeRepository as any,
      surveillanceTypeRepository as any,
      projectRepository as any,
      new TenantScopeService(projectRepository as any),
    );
    return { service, sampleTypeRepository };
  };

  it("offers only types for the project's diseases", async () => {
    const { service } = makeImportService(['AI']);
    const names = (await service.importOptions('P1', admin)).map((o) => o.name);
    expect(names).toContain('Blood'); // AI, FMD and LSD
    expect(names).toContain('Cloacal Swab'); // AI only
    expect(names).not.toContain('Muzzle Swab'); // FMD only
  });

  it('offers the whole list when the project has no diseases', async () => {
    const { service } = makeImportService([]);
    expect(await service.importOptions('P1', admin)).toHaveLength(30);
  });

  it('marks names the project already has', async () => {
    const { service } = makeImportService(['AI'], [' blood ']);
    const options = await service.importOptions('P1', admin);
    expect(options.find((o) => o.name === 'Blood').added).toBe(true);
    expect(options.find((o) => o.name === 'Soil').added).toBe(false);
  });

  it('adds the picked types with all their tags, skipping existing names', async () => {
    const { service, sampleTypeRepository } = makeImportService(
      ['AI'],
      ['Soil'],
    );
    const added = await service.importForProject(
      'P1',
      ['Blood', 'Soil', 'Blood'],
      admin,
    );
    expect(sampleTypeRepository.save).toHaveBeenCalledTimes(1);
    expect(added).toEqual([
      expect.objectContaining({
        name: 'Blood',
        projectId: 'P1',
        status: 'active',
        diseaseShortNames: ['FMD', 'LSD', 'AI'],
        surveillanceType: { id: 'cli', name: 'Clinical' },
      }),
    ]);
  });

  it('refuses names that are not offered to the project', async () => {
    const { service, sampleTypeRepository } = makeImportService(['AI']);
    await expect(
      service.importForProject('P1', ['Blood', 'Muzzle Swab'], admin),
    ).rejects.toThrow('Muzzle Swab');
    expect(sampleTypeRepository.save).not.toHaveBeenCalled();
  });

  it('refuses someone who cannot manage the project', async () => {
    const { service } = makeImportService(['AI']);
    await expect(
      service.importForProject('P1', ['Blood'], user('collector')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.importOptions('P1', user('collector')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
