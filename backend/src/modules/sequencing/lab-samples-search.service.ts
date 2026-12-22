import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Sample } from 'src/entities/sample.entity';
import { TenantScopeService } from 'src/common/authorization/tenant-scope.service';
import { RegionType } from 'src/common/enums/region.enum';
import { SampleStatus } from 'src/common/enums/sample-status.enum';
import { StatusType } from 'src/common/enums/status.enum';

export interface LabSampleSearchResult {
  labTestId: string;
  barcode: string;
  sampleCode: string | null;
  siteName: string;
  collectedAt: string;
  diseaseName: string;
  suggestedFileFormat: string;
  suggestedLibraryType: string;
  suggestedMethod: string;
  /** A12: the project the underlying sample belongs to, used to check the
   * caller can reach it before a sequencing job is submitted against it. */
  projectId: string | null;
}

/** A platform sample as the upload screen shows it. */
export interface MatchedLabSample {
  labTestId: string;
  barcode: string;
  sampleCode: string | null;
  siteName: string;
  collectedAt: Date | null;
  diseaseName: string;
  stateName: string | null;
  districtName: string | null;
  stateId: string | null;
  districtId: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface LabSampleMatch {
  /** The ID as it was asked for. */
  sampleId: string;
  /** The sample's own ID, which can differ in capital letters. */
  barcode: string;
  /** Null when the sample is in the lab but has no test report. */
  sample: MatchedLabSample | null;
}

@Injectable()
export class LabSamplesSearchService {
  constructor(
    @InjectRepository(Sample)
    private readonly sampleRepo: Repository<Sample>,
    private readonly tenantScopeService: TenantScopeService,
  ) {}

  async search(
    query: string = '',
    user?: any,
  ): Promise<LabSampleSearchResult[]> {
    try {
      const tenant = await this.tenantScopeService.forUser(user);
      // A12: fail closed rather than returning every tenant's samples when
      // the caller reaches no project (see common/functions/tenant-scope.ts).
      if (!tenant.isSystem && !tenant.projectIds.length) return [];

      let sql = `
        SELECT
          s.id as "labTestId",
          s.barcode as barcode,
          s."sampleCode" as "sampleCode",
          s."projectId" as "projectId",
          COALESCE(st.name, st."siteCode", s.barcode) as "siteName",
          COALESCE(s."collectedAt", s."collectionTime", NOW()::timestamp) as "collectedAt",
          COALESCE(d.name, 'Tested') as "diseaseName"
        FROM samples s
        LEFT JOIN sites st ON s."siteId" = st.id
        LEFT JOIN lab_tests lt ON s.id = lt."sampleId"
        LEFT JOIN diseases d ON lt."diseaseId" = d.id
        WHERE lt.id IS NOT NULL
      `;

      const params: any[] = [];

      if (!tenant.isSystem) {
        params.push(tenant.projectIds);
        // projects.id (and therefore samples.projectId) is a nanoid text
        // id, not a uuid - see Project.generateId().
        sql += ` AND s."projectId" = ANY($${params.length}::text[])`;
      }

      if (query && query.trim()) {
        params.push(`%${query.trim()}%`);
        sql += `
          AND (
            s.id::text ILIKE $${params.length}
            OR s.barcode ILIKE $${params.length}
            OR s."sampleCode" ILIKE $${params.length}
          )
        `;
      }

      sql += `
        ORDER BY s."collectedAt" DESC NULLS LAST
        LIMIT 20
      `;

      const results = await this.sampleRepo.query(sql, params);

      return results.map((row: any) => ({
        labTestId: row.labTestId,
        barcode: row.barcode || row.sampleCode || row.labTestId,
        sampleCode: row.sampleCode || null,
        siteName: row.siteName || 'Unknown Site',
        collectedAt: this.formatDate(row.collectedAt),
        diseaseName: row.diseaseName || 'Tested',
        suggestedFileFormat: 'FASTA',
        suggestedLibraryType: 'Single End',
        suggestedMethod: 'WGS',
        projectId: row.projectId || null,
      }));
    } catch (error: any) {
      console.error('Error in lab samples search:', error.message);
      return [];
    }
  }

  /**
   * Which of these IDs are samples of this project. An ID has to be a sample's
   * whole barcode or sample code, ignoring case; IDs that aren't found are left
   * out. The whole project is searched, whichever team a sample belongs to, as
   * runs belong to projects. Errors are thrown, not hidden: "couldn't check"
   * must never look like "not on the platform".
   */
  async matchByIds(
    user: any,
    projectId: string,
    sampleIds: string[],
  ): Promise<LabSampleMatch[]> {
    await this.tenantScopeService.assertCanReachProject(
      user,
      projectId,
      'project',
    );
    const wanted = [
      ...new Set(sampleIds.map((id) => id.trim().toLowerCase())),
    ].filter(Boolean);
    if (!wanted.length) return [];

    const samples = await this.sampleRepo
      .createQueryBuilder('sample')
      .leftJoinAndSelect('sample.site', 'site')
      .leftJoinAndSelect('site.location', 'location')
      .leftJoinAndSelect('location.region', 'region')
      .leftJoinAndSelect('region.parentRegion', 'parentRegion')
      .leftJoinAndSelect('sample.diseases', 'disease')
      .where('sample.projectId = :projectId', { projectId })
      .andWhere('sample.status = :status', { status: StatusType.ACTIVE })
      .andWhere(
        '(LOWER(sample.barcode) IN (:...wanted) OR LOWER(sample.sampleCode) IN (:...wanted))',
        { wanted },
      )
      .getMany();
    return sampleIds.flatMap((sampleId) => {
      const sample = this.bestMatch(sampleId.trim(), samples);
      if (!sample) return [];
      const hasReport =
        sample.sampleStatus === SampleStatus.TEST_REPORT_GENERATED &&
        !sample.discardedAt;
      return [
        {
          sampleId,
          barcode: sample.barcode || sample.sampleCode || sample.id,
          sample: hasReport ? this.toMatchedSample(sample) : null,
        },
      ];
    });
  }

  /**
   * Barcodes are unique in a project only as written, so "ab-1" and "AB-1" can
   * both exist: the one written exactly like the ID wins, then any barcode,
   * then a sample code.
   */
  private bestMatch(sampleId: string, samples: Sample[]): Sample | null {
    const wanted = sampleId.toLowerCase();
    return (
      samples.find((s) => s.barcode === sampleId) ??
      samples.find((s) => s.barcode?.toLowerCase() === wanted) ??
      samples.find((s) => s.sampleCode?.toLowerCase() === wanted) ??
      null
    );
  }

  private toMatchedSample(sample: Sample): MatchedLabSample {
    const location = sample.site?.location;
    const regions = [location?.region, location?.region?.parentRegion];
    const regionOf = (type: RegionType) =>
      regions.find((r) => r?.regionType === type) ?? null;
    const state = regionOf(RegionType.STATE);
    const district = regionOf(RegionType.DISTRICT);
    const [lng, lat] = location?.coordinates?.coordinates ?? [];
    // (0, 0) is an unset point, not a place.
    const hasPoint = lat != null && lng != null && !(lat === 0 && lng === 0);
    return {
      labTestId: sample.id,
      barcode: sample.barcode || sample.sampleCode || sample.id,
      sampleCode: sample.sampleCode || null,
      siteName: sample.site?.name || 'Unknown site',
      collectedAt: sample.collectedAt || sample.collectionTime || null,
      diseaseName: sample.diseases?.map((d) => d.name).join(', ') || 'Unknown',
      stateName: state?.name ?? null,
      districtName: district?.name ?? null,
      stateId: state?.id ?? null,
      districtId: district?.id ?? null,
      latitude: hasPoint ? lat : null,
      longitude: hasPoint ? lng : null,
    };
  }

  /**
   * Fetches a single sample by its own id, with no tenant filter - callers
   * must check the returned `projectId` against their own tenant scope
   * (`canReachProject`) before trusting or acting on the result. This keeps
   * "not found" and "not yours" indistinguishable to the caller, which is
   * deliberate (see `SequencingJobsService.handleLabSubmission`).
   */
  async findById(id: string): Promise<LabSampleSearchResult | null> {
    try {
      const sql = `
        SELECT
          s.id as "labTestId",
          s.barcode as barcode,
          s."sampleCode" as "sampleCode",
          s."projectId" as "projectId",
          COALESCE(st.name, st."siteCode", s.barcode) as "siteName",
          COALESCE(s."collectedAt", s."collectionTime", NOW()::timestamp) as "collectedAt",
          COALESCE(d.name, 'Tested') as "diseaseName"
        FROM samples s
        LEFT JOIN sites st ON s."siteId" = st.id
        LEFT JOIN lab_tests lt ON s.id = lt."sampleId"
        LEFT JOIN diseases d ON lt."diseaseId" = d.id
        WHERE s.id = $1
        LIMIT 1
      `;

      const results = await this.sampleRepo.query(sql, [id]);

      if (!results.length) return null;

      const row = results[0];

      return {
        labTestId: row.labTestId,
        barcode: row.barcode || row.sampleCode || row.labTestId,
        sampleCode: row.sampleCode || null,
        siteName: row.siteName || 'Unknown Site',
        collectedAt: this.formatDate(row.collectedAt),
        diseaseName: row.diseaseName || 'Tested',
        suggestedFileFormat: 'FASTA',
        suggestedLibraryType: 'Single End',
        suggestedMethod: 'WGS',
        projectId: row.projectId || null,
      };
    } catch (error: any) {
      console.error('Error finding sample:', error.message);
      return null;
    }
  }

  private formatDate(date: any): string {
    if (!date) return '';

    try {
      return new Date(date).toISOString().split('T')[0];
    } catch {
      return '';
    }
  }
}
