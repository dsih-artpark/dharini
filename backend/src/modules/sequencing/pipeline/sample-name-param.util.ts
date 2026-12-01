/**
 * Pipelines that declare `params.sample_name` write it as the sample column of
 * their VCFs. Without it each tool falls back to its own default ("snippy",
 * "SAMPLE", ...), so a downloaded VCF does not say which sample it is.
 * Dharini fills it from the submission's Sample ID; the submit form never
 * shows it (see stripResourceParams).
 */
export const SAMPLE_NAME_PARAM = 'sample_name';

/** The pipeline accepts letters, digits, `.`, `_` and `-`, up to 64 characters. */
const MAX_SAMPLE_NAME_LENGTH = 64;

export function toPipelineSampleName(sampleId: string): string {
  return sampleId
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .slice(0, MAX_SAMPLE_NAME_LENGTH);
}

/**
 * Returns `params` with `sample_name` set from the Sample ID — only when the
 * pipeline's schema declares it. Pipelines reject params they don't declare,
 * so sending it to one that predates the param would fail the run.
 */
export function withSampleNameParam(
  params: Record<string, unknown> | undefined,
  paramsSchema: Record<string, unknown> | undefined,
  sampleId: string | null | undefined,
): Record<string, unknown> | undefined {
  const properties = paramsSchema?.properties;
  const declared =
    typeof properties === 'object' &&
    properties !== null &&
    SAMPLE_NAME_PARAM in properties;
  const sampleName = sampleId ? toPipelineSampleName(sampleId) : '';

  if (!declared || !sampleName) return params;
  return { ...params, [SAMPLE_NAME_PARAM]: sampleName };
}
