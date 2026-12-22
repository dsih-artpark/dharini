import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import {
  JobStatus,
  SequencingJob,
} from '../../../entities/sequencing-job.entity';
import {
  SequencingSubmission,
  SourceType,
  isExistingSample,
  isNewSample,
} from '../../../entities/sequencing-submission.entity';
import { PipelineVariant } from '../../../entities/pipeline-variant.entity';
import { Region } from '../../../entities/region.entity';
import {
  SequencingAccessContext,
  SequencingJobsService,
} from '../sequencing-jobs.service';
import { buildComparison } from './comparison.util';
import {
  buildPlaceIndex,
  matchNcbiPlace,
  PlaceIndex,
  PlaceRegionRow,
} from './place-match.util';
import type {
  PopulationAnalysisResult,
  PopulationRun,
  PopulationRunPlace,
  RunBlockedReason,
} from './population-analysis.types';

interface RegionLookup {
  index: PlaceIndex;
  /** 'state:27' / 'district:466' → name as in the regions table. */
  names: Map<string, string>;
}

interface LabPlaceRow {
  sampleId: string;
  collectionDate: string | null;
  lat: number | null;
  lng: number | null;
  siteName: string | null;
  village: string | null;
  r1Type: string | null;
  r1Lgd: string | null;
  r2Type: string | null;
  r2Lgd: string | null;
  r3Type: string | null;
  r3Lgd: string | null;
}

const NO_PLACE: PopulationRunPlace = {
  precision: null,
  lat: null,
  lng: null,
  stateLgd: null,
  stateName: null,
  districtLgd: null,
  districtName: null,
  locality: null,
  approximate: false,
};

/**
 * How many variants the pipeline says it called, from the run's metrics
 * (the same keys the records list reads). Null when it didn't say.
 */
function reportedVariantCount(
  metrics: Record<string, unknown> | null | undefined,
): number | null {
  for (const key of ['variant_count', 'variantCount']) {
    const raw = metrics?.[key];
    if (raw == null || raw === '') continue;
    const num = Number(raw);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

const BLOCKED_TEXT: Record<RunBlockedReason, string> = {
  variants_cut_off: 'its variant list was cut off by the pipeline',
  variants_not_received: 'no variant list was received for it',
  details_missing: 'its place and collection date are missing',
  place_missing: 'its place is missing',
};

/**
 * Sequencing → Population analysis: which finished runs can be compared, and
 * the comparison itself (see comparison.util). Every run goes through
 * SequencingJobsService.isAccessible, the same tenant rule as the records
 * list, so a caller can only ever compare runs they can already see.
 */
@Injectable()
export class PopulationAnalysisService {
  private regionLookup: RegionLookup | null = null;

  constructor(
    private readonly sequencing: SequencingJobsService,
    @InjectRepository(SequencingJob)
    private readonly jobRepo: Repository<SequencingJob>,
    @InjectRepository(PipelineVariant)
    private readonly variantRepo: Repository<PipelineVariant>,
    @InjectRepository(Region)
    private readonly regionRepo: Repository<Region>,
  ) {}

  /**
   * One row per submission the caller can see: its newest finished run
   * (a retry leaves the failed run behind). Unfinished runs are not listed.
   */
  async listRuns(ctx: SequencingAccessContext): Promise<PopulationRun[]> {
    const jobs = await this.jobRepo.find({
      where: { status: JobStatus.COMPLETED },
      relations: ['submission'],
      order: { createdAt: 'DESC' },
    });

    const latest: SequencingJob[] = [];
    const seen = new Set<string>();
    for (const job of jobs) {
      if (!job.submission || seen.has(job.submissionId)) continue;
      seen.add(job.submissionId);
      if (this.sequencing.isAccessible(ctx, job.submission)) latest.push(job);
    }
    if (!latest.length) return [];

    const submissions = latest.map((job) => job.submission);
    const regions = await this.loadRegions();
    const [variantCounts, labPlaces] = await Promise.all([
      this.countVariants(latest.map((job) => job.id)),
      this.loadLabPlaces(submissions),
    ]);

    return latest.map((job) =>
      this.toRun(job, variantCounts.get(job.id) ?? 0, labPlaces, regions),
    );
  }

  async run(
    ctx: SequencingAccessContext,
    jobIds: string[],
  ): Promise<PopulationAnalysisResult> {
    const ids = [...new Set(jobIds)];
    if (ids.length < 2) {
      throw new BadRequestException('Select at least 2 VCFs to compare');
    }

    const runs = new Map(
      (await this.listRuns(ctx)).map((run) => [run.jobId, run]),
    );
    const selected = ids.map((id) => {
      const run = runs.get(id);
      // Not finished, not the newest run of its sample, or not visible to
      // this caller: all look the same, so ids can't be probed.
      if (!run) {
        throw new NotFoundException(
          'A selected VCF was not found among the finished runs you can see',
        );
      }
      return run;
    });

    const blocked = selected.find((run) => run.blockedReason);
    if (blocked?.blockedReason) {
      throw new BadRequestException(
        `${blocked.label} can't be compared: ${BLOCKED_TEXT[blocked.blockedReason]}`,
      );
    }
    if (new Set(selected.map((run) => run.pipelineId ?? '')).size > 1) {
      throw new BadRequestException(
        'The selected VCFs come from different pipelines. Compare runs of one pipeline at a time.',
      );
    }
    const samples = new Map<string, string>();
    for (const run of selected) {
      const other = samples.get(run.sampleKey);
      if (other) {
        throw new BadRequestException(
          `${other} and ${run.label} are the same sample. Select it once.`,
        );
      }
      samples.set(run.sampleKey, run.label);
    }

    const rows = await this.variantRepo.find({
      where: { jobId: In(ids) },
      select: {
        jobId: true,
        chrom: true,
        pos: true,
        ref: true,
        alt: true,
        effect: true,
        impact: true,
        gene: true,
        hgvsP: true,
      },
    });
    const comparison = buildComparison(ids, rows);

    return {
      pipelineId: selected[0].pipelineId,
      samples: selected.map((run) => ({
        ...run,
        totalMutations: comparison.perRun[run.jobId]?.total ?? 0,
        uniqueMutations: comparison.perRun[run.jobId]?.unique ?? 0,
      })),
      mutations: comparison.mutations,
      impacts: comparison.impacts,
    };
  }

  /**
   * States and districts with their LGD codes, loaded once. Not cached while
   * the table is empty (regions are seeded after the API starts), so a later
   * request picks them up.
   */
  private async loadRegions(): Promise<RegionLookup | null> {
    if (this.regionLookup) return this.regionLookup;
    const rows: {
      lgdCode: string;
      name: string;
      regionType: 'state' | 'district';
      parentLgd: string | null;
    }[] = await this.regionRepo.query(`
      SELECT r."lgdCode" AS "lgdCode", r.name AS name,
             r."regionType" AS "regionType", p."lgdCode" AS "parentLgd"
      FROM regions r
      LEFT JOIN regions p ON p.id = r."parentRegionId"
      WHERE r."regionType" IN ('state', 'district') AND r."lgdCode" IS NOT NULL
    `);
    if (!rows.length) return null;

    const placeRows: PlaceRegionRow[] = rows.map((row) => ({
      lgdCode: String(row.lgdCode),
      name: row.name,
      regionType: row.regionType,
      stateLgd: row.regionType === 'district' ? row.parentLgd : null,
    }));
    this.regionLookup = {
      index: buildPlaceIndex(placeRows),
      names: new Map(
        placeRows.map((row) => [`${row.regionType}:${row.lgdCode}`, row.name]),
      ),
    };
    return this.regionLookup;
  }

  private async countVariants(jobIds: string[]): Promise<Map<string, number>> {
    const rows: { jobId: string; count: number }[] =
      await this.variantRepo.query(
        `SELECT job_id AS "jobId", COUNT(*)::int AS count
         FROM pipeline_variants
         WHERE job_id = ANY($1::uuid[])
         GROUP BY job_id`,
        [jobIds],
      );
    return new Map(rows.map((row) => [row.jobId, Number(row.count)]));
  }

  /**
   * For lab samples: the sample's own collection point (else its site's),
   * the region that point belongs to, and the collection date. A lab
   * submission's labTestId holds the sample id (LabSamplesSearchService).
   */
  private async loadLabPlaces(
    submissions: SequencingSubmission[],
  ): Promise<Map<string, LabPlaceRow>> {
    const sampleIds = submissions
      .filter((sub) => isExistingSample(sub.sourceType) && sub.labTestId)
      .map((sub) => sub.labTestId as string);
    if (!sampleIds.length) return new Map();

    const rows: LabPlaceRow[] = await this.jobRepo.query(
      `SELECT s.id AS "sampleId",
              to_char(COALESCE(s."collectedAt", s."collectionTime"), 'YYYY-MM-DD') AS "collectionDate",
              ST_Y(COALESCE(ls.coordinates, lt.coordinates)::geometry) AS lat,
              ST_X(COALESCE(ls.coordinates, lt.coordinates)::geometry) AS lng,
              st.name AS "siteName", st.village AS village,
              r."regionType" AS "r1Type", r."lgdCode" AS "r1Lgd",
              p."regionType" AS "r2Type", p."lgdCode" AS "r2Lgd",
              g."regionType" AS "r3Type", g."lgdCode" AS "r3Lgd"
       FROM samples s
       LEFT JOIN sites st ON st.id = s."siteId"
       LEFT JOIN locations ls ON ls.id = s.location_id
       LEFT JOIN locations lt ON lt.id = st.location_id
       LEFT JOIN regions r ON r.id = COALESCE(ls."regionId", lt."regionId")
       LEFT JOIN regions p ON p.id = r."parentRegionId"
       LEFT JOIN regions g ON g.id = p."parentRegionId"
       WHERE s.id = ANY($1::uuid[])`,
      [sampleIds],
    );
    return new Map(rows.map((row) => [row.sampleId, row]));
  }

  private toRun(
    job: SequencingJob,
    variantCount: number,
    labPlaces: Map<string, LabPlaceRow>,
    regions: RegionLookup | null,
  ): PopulationRun {
    const sub = job.submission;
    const name = (type: 'state' | 'district', lgd: string | null) =>
      lgd ? (regions?.names.get(`${type}:${lgd}`) ?? null) : null;

    let source: PopulationRun['source'] = 'manual';
    let label = sub.sampleBarcode || sub.seqId;
    let sampleKey = `manual:${label.trim().toLowerCase()}`;
    let place: PopulationRunPlace = { ...NO_PLACE };
    let collectionDate: string | null = null;

    if (sub.sourceType === SourceType.NCBI) {
      source = 'ncbi';
      label = sub.ncbiAccession || label;
      sampleKey = `ncbi:${label.split('.')[0].trim().toUpperCase()}`;
    }
    // The place saved as NCBI-style text. Matched on every request, not
    // stored: it's cheap, and a fix to the region names applies at once.
    // Until the regions table is seeded, nothing can be placed.
    const savedPlace = (): PopulationRunPlace => {
      const match = regions
        ? matchNcbiPlace(sub.ncbiGeoLocName, regions.index)
        : null;
      const stateLgd = match?.stateLgd ?? null;
      const districtLgd = match?.districtLgd ?? null;
      return {
        ...NO_PLACE,
        precision: districtLgd ? 'district' : stateLgd ? 'state' : null,
        stateLgd,
        stateName: name('state', stateLgd),
        districtLgd,
        districtName: name('district', districtLgd),
        locality: match?.locality ?? null,
        approximate: match?.match === 'approximate',
      };
    };

    if (sub.sourceType === SourceType.NCBI || isNewSample(sub.sourceType)) {
      // A new sample's place and date are saved in the same columns and the
      // same text style as an NCBI record's, so both are read alike.
      place = savedPlace();
      collectionDate = sub.ncbiCollectionDate ?? null;
    } else if (isExistingSample(sub.sourceType)) {
      source = 'lab';
      sampleKey = `lab:${sub.labTestId ?? sub.id}`;
      const lab = sub.labTestId ? labPlaces.get(sub.labTestId) : undefined;
      if (lab) {
        const levels: [string | null, string | null][] = [
          [lab.r1Type, lab.r1Lgd],
          [lab.r2Type, lab.r2Lgd],
          [lab.r3Type, lab.r3Lgd],
        ];
        const lgdOf = (type: string) =>
          levels.find(([t, lgd]) => t === type && lgd)?.[1] ?? null;
        const stateLgd = lgdOf('state');
        const districtLgd = lgdOf('district');
        const lat = lab.lat == null ? null : Number(lab.lat);
        const lng = lab.lng == null ? null : Number(lab.lng);
        // (0, 0) is an unset point, not a place in the Gulf of Guinea.
        const hasPoint =
          lat != null && lng != null && !(lat === 0 && lng === 0);
        place = {
          ...NO_PLACE,
          precision: hasPoint
            ? 'gps'
            : districtLgd
              ? 'district'
              : stateLgd
                ? 'state'
                : null,
          lat: hasPoint ? lat : null,
          lng: hasPoint ? lng : null,
          stateLgd,
          stateName: name('state', stateLgd),
          districtLgd,
          districtName: name('district', districtLgd),
          locality: lab.village || lab.siteName || null,
        };
        collectionDate = lab.collectionDate;
      }
      // A place or date the user changed for this run wins over the
      // platform sample's. An edited place is placed by district or state;
      // its point is kept only as text.
      if (sub.ncbiGeoLocName) {
        const edited = savedPlace();
        if (edited.precision) place = edited;
      }
      if (sub.ncbiCollectionDate) collectionDate = sub.ncbiCollectionDate;
    }

    // Variant problems first: they make a run's results wrong, not just
    // hard to place. The pipeline's own count (in the run's metrics) says
    // how many variants it called; fewer stored rows means the list sent
    // with the result was cut short, or never arrived at all (a run
    // finished by the reconciliation sweep, which carries no list).
    const reported = reportedVariantCount(job.metrics);
    let blockedReason: RunBlockedReason | null = null;
    if (variantCount === 0 && (reported == null || reported > 0))
      blockedReason = 'variants_not_received';
    else if (reported != null && variantCount < reported)
      blockedReason = 'variants_cut_off';
    else if (!place.precision)
      // A new sample with nothing saved: it was run before its place and
      // date were kept, or they were left empty.
      blockedReason =
        source === 'manual' && !collectionDate
          ? 'details_missing'
          : 'place_missing';

    return {
      jobId: job.id,
      seqId: sub.seqId,
      label,
      source,
      sampleKey,
      pipelineId: job.pipelineId,
      pipelineVersion: job.pipelineVersion,
      place,
      collectionDate,
      variantCount,
      blockedReason,
      finishedAt: job.finishedAt
        ? new Date(job.finishedAt).toISOString()
        : null,
    };
  }
}
