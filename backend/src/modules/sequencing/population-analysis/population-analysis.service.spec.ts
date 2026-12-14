import { BadRequestException, NotFoundException } from '@nestjs/common';

import { PopulationAnalysisService } from './population-analysis.service';
import { SequencingAccessContext } from '../sequencing-jobs.service';

const ctx: SequencingAccessContext = {
  userId: 'u1',
  projectIds: ['P1'],
  unrestricted: false,
  ownerFallback: true,
};

type Sub = Record<string, unknown>;

function submission(id: string, extra: Sub = {}): Sub {
  return {
    id,
    seqId: `SEQ-${id}`,
    sourceType: 'ncbi',
    projectId: 'P1',
    sampleBarcode: null,
    ncbiAccession: `PP${id}.1`,
    ncbiGeoLocName: 'India: Karanji, Ahmednagar',
    ncbiCollectionDate: '2023-08-12',
    labTestId: null,
    ...extra,
  };
}

function job(id: string, sub: Sub, extra: Sub = {}) {
  return {
    id,
    submissionId: sub.id,
    submission: sub,
    pipelineId: 'snippy-fasta',
    pipelineVersion: '1.0.0',
    // The pipeline's own count; the tests store 3 variant rows per run.
    metrics: { variant_count: 3 } as Record<string, unknown> | null,
    finishedAt: null,
    ...extra,
  };
}

const REGIONS = [
  { lgdCode: '27', name: 'Maharashtra', regionType: 'state', parentLgd: '1' },
  { lgdCode: '21', name: 'Odisha', regionType: 'state', parentLgd: '1' },
  {
    lgdCode: '466',
    name: 'Ahilyanagar',
    regionType: 'district',
    parentLgd: '27',
  },
  { lgdCode: '490', name: 'Pune', regionType: 'district', parentLgd: '27' },
];

function setup(opts: {
  jobs: ReturnType<typeof job>[];
  counts?: Record<string, number>;
  variants?: Record<string, unknown>[];
  labRows?: Record<string, unknown>[];
  regions?: typeof REGIONS;
}) {
  const sequencing = {
    isAccessible: jest.fn(
      (_ctx: unknown, sub: Sub) => sub.projectId !== 'HIDDEN',
    ),
  };
  const jobRepo = {
    find: jest.fn().mockResolvedValue(opts.jobs),
    query: jest.fn().mockResolvedValue(opts.labRows ?? []),
  };
  const counts = opts.counts ?? {};
  const variantRepo = {
    query: jest
      .fn()
      .mockResolvedValue(
        Object.entries(counts).map(([jobId, count]) => ({ jobId, count })),
      ),
    find: jest.fn().mockResolvedValue(opts.variants ?? []),
  };
  const regionRepo = {
    query: jest.fn().mockResolvedValue(opts.regions ?? REGIONS),
  };
  const service = new PopulationAnalysisService(
    sequencing as never,
    jobRepo as never,
    variantRepo as never,
    regionRepo as never,
  );
  return { service, jobRepo, variantRepo, regionRepo };
}

describe('PopulationAnalysisService.listRuns', () => {
  it('lists the newest finished run per submission the caller can see', async () => {
    const a = submission('a');
    const hidden = submission('h', { projectId: 'HIDDEN' });
    // find() returns newest first; 'a2' is the retry that finished.
    const { service } = setup({
      jobs: [job('a2', a), job('a1', a), job('h1', hidden)],
      counts: { a2: 3, a1: 3, h1: 3 },
    });
    const runs = await service.listRuns(ctx);
    expect(runs.map((r) => r.jobId)).toEqual(['a2']);
  });

  it('places an NCBI sample from its saved place text', async () => {
    const a = submission('a');
    const { service } = setup({
      jobs: [job('a1', a)],
      counts: { a1: 3 },
    });
    const [run] = await service.listRuns(ctx);
    expect(run.place).toMatchObject({
      precision: 'district',
      stateName: 'Maharashtra',
      districtName: 'Ahilyanagar',
      locality: 'Karanji',
      approximate: false,
    });
    expect(run).toMatchObject({
      label: 'PPa.1',
      sampleKey: 'ncbi:PPA',
      collectionDate: '2023-08-12',
      blockedReason: null,
    });
  });

  it('cannot place an NCBI sample while the regions table is empty', async () => {
    const { service } = setup({
      jobs: [job('a1', submission('a'))],
      counts: { a1: 3 },
      regions: [],
    });
    const [run] = await service.listRuns(ctx);
    expect(run.blockedReason).toBe('place_missing');
  });

  it('gives each run that cannot be compared its reason', async () => {
    const { service } = setup({
      jobs: [
        // The pipeline called 5000; only 3 rows came with the result.
        job('cut', submission('c'), { metrics: { variant_count: 5000 } }),
        // Called 3, but no list arrived (finished by the sweep).
        job('none', submission('n')),
        // No count from the pipeline and no rows: nothing to compare.
        job('unknown', submission('u'), { metrics: null }),
        job(
          'manual',
          submission('m', { sourceType: 'manual', sampleBarcode: 'X1' }),
        ),
        job('india', submission('i', { ncbiGeoLocName: 'India' })),
        job('zero', submission('z'), { metrics: { variant_count: 0 } }),
        // No count from the pipeline, but rows arrived: nothing says it's short.
        job('rows', submission('r'), { metrics: null }),
      ],
      counts: { cut: 3, manual: 3, india: 3, rows: 3 },
    });
    const reasons = Object.fromEntries(
      (await service.listRuns(ctx)).map((r) => [r.jobId, r.blockedReason]),
    );
    expect(reasons).toEqual({
      cut: 'variants_cut_off',
      none: 'variants_not_received',
      unknown: 'variants_not_received',
      manual: 'details_missing',
      india: 'place_missing',
      // A run that really called no variants is still comparable.
      zero: null,
      rows: null,
    });
  });

  it('places a lab sample at its GPS point, with district, state and date', async () => {
    const lab = submission('l', {
      sourceType: 'lab',
      labTestId: 'sample-1',
      sampleBarcode: 'BC-1',
      ncbiAccession: null,
    });
    const { service } = setup({
      jobs: [job('l1', lab)],
      counts: { l1: 3 },
      labRows: [
        {
          sampleId: 'sample-1',
          collectionDate: '2024-02-01',
          lat: 18.5,
          lng: 73.8,
          siteName: 'Farm A',
          village: null,
          r1Type: 'district',
          r1Lgd: '490',
          r2Type: 'state',
          r2Lgd: '27',
          r3Type: 'country',
          r3Lgd: null,
        },
      ],
    });
    const [run] = await service.listRuns(ctx);
    expect(run).toMatchObject({
      source: 'lab',
      label: 'BC-1',
      sampleKey: 'lab:sample-1',
      collectionDate: '2024-02-01',
      blockedReason: null,
      place: {
        precision: 'gps',
        lat: 18.5,
        lng: 73.8,
        districtLgd: '490',
        districtName: 'Pune',
        stateLgd: '27',
        locality: 'Farm A',
      },
    });
  });
});

describe('PopulationAnalysisService.run', () => {
  const variants = [
    {
      jobId: 'a1',
      chrom: 'c',
      pos: 1,
      ref: 'A',
      alt: 'G',
      effect: 'x',
      impact: 'HIGH',
      gene: 'g',
      hgvsP: null,
    },
    {
      jobId: 'b1',
      chrom: 'c',
      pos: 1,
      ref: 'A',
      alt: 'G',
      effect: 'x',
      impact: 'HIGH',
      gene: 'g',
      hgvsP: null,
    },
    {
      jobId: 'b1',
      chrom: 'c',
      pos: 9,
      ref: 'C',
      alt: 'T',
      effect: 'y',
      impact: 'LOW',
      gene: 'g',
      hgvsP: null,
    },
  ];

  it('compares the selected runs', async () => {
    const { service } = setup({
      jobs: [job('a1', submission('a')), job('b1', submission('b'))],
      counts: { a1: 3, b1: 3 },
      variants,
    });
    const result = await service.run(ctx, ['a1', 'b1']);
    expect(result.pipelineId).toBe('snippy-fasta');
    expect(
      result.samples.map((s) => [s.jobId, s.totalMutations, s.uniqueMutations]),
    ).toEqual([
      ['a1', 1, 0],
      ['b1', 2, 1],
    ]);
    expect(result.mutations.map((m) => [m.key, m.class])).toEqual([
      ['c:1:A>G', 'core'],
      ['c:9:C>T', 'singleton'],
    ]);
    expect(result.impacts).toEqual(['HIGH', 'LOW']);
  });

  it('needs two different runs', async () => {
    const { service } = setup({ jobs: [job('a1', submission('a'))] });
    await expect(service.run(ctx, ['a1', 'a1'])).rejects.toThrow(
      BadRequestException,
    );
  });

  it('404s a run the caller cannot see', async () => {
    const { service } = setup({
      jobs: [
        job('a1', submission('a')),
        job('h1', submission('h', { projectId: 'HIDDEN' })),
      ],
      counts: { a1: 3, h1: 3 },
    });
    await expect(service.run(ctx, ['a1', 'h1'])).rejects.toThrow(
      NotFoundException,
    );
  });

  it('refuses runs that cannot be compared, other pipelines and repeats', async () => {
    const a = job('a1', submission('a'));
    const cases: [ReturnType<typeof job>[], RegExp][] = [
      [
        [a, job('b1', submission('b', { ncbiGeoLocName: 'India' }))],
        /place is missing/,
      ],
      [
        [a, job('b1', submission('b'), { pipelineId: 'ont-lsdv' })],
        /different pipelines/,
      ],
      // Same accession submitted twice (another version suffix).
      [
        [a, job('b1', submission('b', { ncbiAccession: 'PPa.2' }))],
        /same sample/,
      ],
    ];
    for (const [jobs, message] of cases) {
      const { service } = setup({ jobs, counts: { a1: 3, b1: 3 } });
      await expect(service.run(ctx, ['a1', 'b1'])).rejects.toThrow(message);
    }
  });
});
