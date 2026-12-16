import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, QueryFailedError, Repository } from 'typeorm';
import { TenantScopeService } from 'src/common/authorization/tenant-scope.service';
import { SampleTypeImportOption } from 'src/common/dto/response/sample-type.response';
import { StatusType } from 'src/common/enums/status.enum';
import { Project } from 'src/entities/project.entity';
import { SampleType } from 'src/entities/sample-type.entity';
import { SurveillanceType } from 'src/entities/surveillance-type.entity';
import { User } from 'src/entities/user.entity';
import { sampleTypes as predefinedSampleTypes } from 'src/seeder/data';
import { CreateSampleTypeDto } from './dto/create-sample-type.dto';
import { UpdateSampleTypeDto } from './dto/update-sample-type.dto';
import {
  findProjectSampleTypeByName,
  sampleTypeNameKey,
  sampleTypeNameKeySql,
} from './resolve-project-sample-type';

// Postgres unique_violation, raised by UQ_sample_types_project_name when two
// requests add the same name at once.
const UNIQUE_VIOLATION = '23505';

@Injectable()
export class SampleTypeService {
  constructor(
    @InjectRepository(SampleType)
    private readonly sampleTypeRepository: Repository<SampleType>,
    @InjectRepository(SurveillanceType)
    private readonly surveillanceTypeRepository: Repository<SurveillanceType>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    private readonly tenantScopeService: TenantScopeService,
  ) {}

  private baseQuery() {
    return this.sampleTypeRepository
      .createQueryBuilder('sampleType')
      .leftJoinAndSelect('sampleType.surveillanceType', 'surveillanceType');
  }

  /**
   * Active sample types of every project the caller can reach. Only mobile
   * builds from before sample types were per project still call this; each
   * row carries its projectId.
   */
  async findForUser(user: User): Promise<SampleType[]> {
    const tenant = await this.tenantScopeService.forUser(user);
    const query = this.baseQuery()
      .where('sampleType.status = :active', { active: StatusType.ACTIVE })
      .andWhere('sampleType.projectId IS NOT NULL')
      .orderBy('sampleType.name', 'ASC');
    if (!tenant.isSystem) {
      if (!tenant.projectIds.length) return [];
      query.andWhere('sampleType.projectId IN (:...projectIds)', {
        projectIds: tenant.projectIds,
      });
    }
    return query.getMany();
  }

  async findOneForUser(id: string, user: User): Promise<SampleType> {
    const sampleType = await this.baseQuery()
      .where('sampleType.id = :id', { id })
      .getOne();
    if (
      !sampleType?.projectId ||
      !(await this.tenantScopeService.canReachProject(
        user,
        sampleType.projectId,
      ))
    ) {
      throw new NotFoundException('Sample type not found');
    }
    return sampleType;
  }

  /**
   * Project admins (the project's admin list, or a project-level role),
   * admins of the project's workspace, and super admins.
   */
  canManage(user: User, project: Project): boolean {
    if (this.tenantScopeService.isSystem(user)) return true;
    if (this.tenantScopeService.administersWorkspace(user, project.workspaceId))
      return true;
    if (this.tenantScopeService.administersProject(user, project.id))
      return true;
    return (project.projectAdmins ?? []).some((admin) => admin.id === user?.id);
  }

  private async loadProject(projectId: string): Promise<Project> {
    const project = await this.projectRepository.findOne({
      where: { id: projectId },
      relations: ['projectAdmins', 'diseases'],
    });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  private assertCanManage(user: User, project: Project) {
    if (!this.canManage(user, project)) {
      throw new ForbiddenException(
        "Only this project's admins can change its sample types",
      );
    }
  }

  async listForProject(
    projectId: string,
    user: User,
    includeInactive: boolean,
  ): Promise<{ data: SampleType[]; canManage: boolean }> {
    const project = await this.loadProject(projectId);
    const statuses = includeInactive
      ? [StatusType.ACTIVE, StatusType.INACTIVE]
      : [StatusType.ACTIVE];
    const data = await this.baseQuery()
      .where('sampleType.projectId = :projectId', { projectId })
      .andWhere('sampleType.status IN (:...statuses)', { statuses })
      .orderBy('sampleType.name', 'ASC')
      .getMany();
    return { data, canManage: this.canManage(user, project) };
  }

  /** Names the workspace's other projects use, to keep spellings consistent. */
  async nameSuggestions(projectId: string): Promise<string[]> {
    const project = await this.loadProject(projectId);
    if (!project.workspaceId) return [];
    const rows: { name: string }[] = await this.sampleTypeRepository
      .createQueryBuilder('sampleType')
      .innerJoin('sampleType.project', 'project')
      .select('MIN(TRIM(sampleType.name))', 'name')
      .where('project.workspaceId = :workspaceId', {
        workspaceId: project.workspaceId,
      })
      .andWhere('sampleType.projectId != :projectId', { projectId })
      .andWhere('sampleType.status != :deleted', {
        deleted: StatusType.DELETED,
      })
      .groupBy(sampleTypeNameKeySql('sampleType.name'))
      .orderBy('MIN(TRIM(sampleType.name))', 'ASC')
      .getRawMany();
    return rows.map((row) => row.name);
  }

  // Any surveillance type is allowed: collectors pick Clinical or
  // Environmental on each visit, whatever the project is set to.
  private async resolveSurveillanceType(
    surveillanceTypeId: string,
  ): Promise<SurveillanceType> {
    const surveillanceType = await this.surveillanceTypeRepository.findOne({
      where: { id: surveillanceTypeId },
    });
    if (!surveillanceType)
      throw new BadRequestException('Surveillance type not found');
    return surveillanceType;
  }

  // `current` is what the type is tagged with today. Imported types, and those
  // copied from the old shared list, can be tagged with diseases the project
  // doesn't have, and those tags may stay when the type is edited.
  private checkDiseases(
    project: Project,
    shortNames?: string[] | null,
    current?: string[] | null,
  ) {
    const names = [
      ...new Set((shortNames ?? []).map((name) => name.trim()).filter(Boolean)),
    ];
    const own = (project.diseases ?? []).map((d) => d.shortName);
    const allowed = [...own, ...(current ?? [])];
    // A project set up without diseases may tag any of them.
    const notInProject = own.length
      ? names.filter((name) => !allowed.includes(name))
      : [];
    if (notInProject.length) {
      throw new BadRequestException(
        `Not diseases of this project: ${notInProject.join(', ')}`,
      );
    }
    return names;
  }

  private async assertNameFree(
    projectId: string,
    name: string,
    exceptId?: string,
  ) {
    const existing = await findProjectSampleTypeByName(
      this.sampleTypeRepository.manager,
      projectId,
      name,
    );
    if (existing && existing.id !== exceptId) {
      throw new ConflictException(
        `This project already has a sample type named "${existing.name}"`,
      );
    }
  }

  private isDuplicateName(error: unknown): boolean {
    return (
      error instanceof QueryFailedError &&
      (error as any).code === UNIQUE_VIOLATION
    );
  }

  private async save(sampleType: SampleType): Promise<SampleType> {
    try {
      const saved = await this.sampleTypeRepository.save(sampleType);
      return this.baseQuery()
        .where('sampleType.id = :id', { id: saved.id })
        .getOne();
    } catch (error) {
      if (this.isDuplicateName(error)) {
        throw new ConflictException(
          `This project already has a sample type named "${sampleType.name}"`,
        );
      }
      throw error;
    }
  }

  async createForProject(
    projectId: string,
    dto: CreateSampleTypeDto,
    user: User,
  ): Promise<SampleType> {
    const project = await this.loadProject(projectId);
    this.assertCanManage(user, project);

    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Name is required');
    await this.assertNameFree(projectId, name);

    return this.save(
      this.sampleTypeRepository.create({
        name,
        emojiIcon: dto.emojiIcon || null,
        abbreviation: dto.abbreviation?.trim() || null,
        diseaseShortNames: this.checkDiseases(project, dto.diseaseShortNames),
        surveillanceType: await this.resolveSurveillanceType(
          dto.surveillanceType,
        ),
        status: dto.status ?? StatusType.ACTIVE,
        projectId,
      }),
    );
  }

  // The ready-made types for this project: those tagged with one of its
  // diseases, or all of them when it has no diseases set.
  private predefinedFor(project: Project) {
    const own = (project.diseases ?? []).map((d) => d.shortName);
    return predefinedSampleTypes.flatMap((group) =>
      group.samples
        .filter(
          (type) => !own.length || type.diseases.some((d) => own.includes(d)),
        )
        .map((type) => ({ ...type, surveillanceType: group.name })),
    );
  }

  // Turned-off types count: their name is still taken.
  private async takenNameKeys(projectId: string): Promise<Set<string>> {
    const existing = await this.sampleTypeRepository.find({
      select: { id: true, name: true },
      where: { projectId, status: Not(StatusType.DELETED) },
    });
    return new Set(existing.map((type) => sampleTypeNameKey(type.name)));
  }

  /** The ready-made types an admin can import, and which ones are in already. */
  async importOptions(
    projectId: string,
    user: User,
  ): Promise<SampleTypeImportOption[]> {
    const project = await this.loadProject(projectId);
    this.assertCanManage(user, project);

    const taken = await this.takenNameKeys(projectId);
    return this.predefinedFor(project).map((type) => ({
      name: type.name,
      emojiIcon: type.emojiIcon,
      diseaseShortNames: type.diseases,
      surveillanceType: type.surveillanceType,
      added: taken.has(sampleTypeNameKey(type.name)),
    }));
  }

  /**
   * Adds the picked ready-made types to the project, as its own copies. Names
   * the project already has are skipped. Returns the types it added.
   */
  async importForProject(
    projectId: string,
    names: string[],
    user: User,
  ): Promise<SampleType[]> {
    const project = await this.loadProject(projectId);
    this.assertCanManage(user, project);

    const options = this.predefinedFor(project);
    const known = new Set(options.map((type) => sampleTypeNameKey(type.name)));
    const unknown = names.filter((name) => !known.has(sampleTypeNameKey(name)));
    if (unknown.length) {
      throw new BadRequestException(
        `Not available to import in this project: ${unknown.join(', ')}`,
      );
    }

    const picked = new Set(names.map(sampleTypeNameKey));
    const taken = await this.takenNameKeys(projectId);
    const toAdd = options.filter((type) => {
      const key = sampleTypeNameKey(type.name);
      return picked.has(key) && !taken.has(key);
    });
    if (!toAdd.length) return [];

    const surveillanceTypes = await this.surveillanceTypeRepository.find({
      where: { name: In([...new Set(toAdd.map((t) => t.surveillanceType))]) },
    });
    const rows = toAdd.map((type) => {
      const surveillanceType = surveillanceTypes.find(
        (s) => s.name === type.surveillanceType,
      );
      if (!surveillanceType) {
        throw new BadRequestException(
          `Surveillance type "${type.surveillanceType}" not found`,
        );
      }
      return this.sampleTypeRepository.create({
        name: type.name,
        emojiIcon: type.emojiIcon,
        // All its tags, also for diseases the project doesn't have (yet).
        diseaseShortNames: type.diseases,
        surveillanceType,
        status: StatusType.ACTIVE,
        projectId,
      });
    });

    try {
      // One transaction: either every picked type is added or none is.
      return await this.sampleTypeRepository.save(rows);
    } catch (error) {
      if (this.isDuplicateName(error)) {
        throw new ConflictException(
          'Someone just added one of these sample types. Refresh and try again.',
        );
      }
      throw error;
    }
  }

  async updateForProject(
    projectId: string,
    id: string,
    dto: UpdateSampleTypeDto,
    user: User,
  ): Promise<SampleType> {
    const project = await this.loadProject(projectId);
    this.assertCanManage(user, project);

    const sampleType = await this.sampleTypeRepository.findOne({
      where: { id, projectId },
      relations: ['surveillanceType'],
    });
    if (!sampleType || sampleType.status === StatusType.DELETED) {
      throw new NotFoundException('Sample type not found in this project');
    }

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('Name is required');
      await this.assertNameFree(projectId, name, id);
      sampleType.name = name;
    }
    if (dto.surveillanceType !== undefined) {
      sampleType.surveillanceType = await this.resolveSurveillanceType(
        dto.surveillanceType,
      );
    }
    if (dto.diseaseShortNames !== undefined) {
      sampleType.diseaseShortNames = this.checkDiseases(
        project,
        dto.diseaseShortNames,
        sampleType.diseaseShortNames,
      );
    }
    if (dto.emojiIcon !== undefined)
      sampleType.emojiIcon = dto.emojiIcon || null;
    if (dto.abbreviation !== undefined)
      sampleType.abbreviation = dto.abbreviation?.trim() || null;
    if (dto.status !== undefined) sampleType.status = dto.status;

    return this.save(sampleType);
  }
}
