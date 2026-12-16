// Sample types belong to a single project, so the statistics routes match
// them across projects by name and take `sampleTypeName` (the lowercased,
// trimmed name that /statistics/project-sample-types returns as `id`). The
// filter state keeps its `sampleTypeId` key; this renames it on the way out.
export const withSampleTypeName = <
  T extends { sampleTypeId?: string | string[] },
>(
  params: T,
): Omit<T, "sampleTypeId"> & { sampleTypeName?: string | string[] } => {
  const { sampleTypeId, ...rest } = params;
  return { ...rest, sampleTypeName: sampleTypeId };
};
