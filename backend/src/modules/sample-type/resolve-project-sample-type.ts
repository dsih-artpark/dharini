import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { StatusType } from 'src/common/enums/status.enum';
import { SampleType } from 'src/entities/sample-type.entity';
import { EntityManager } from 'typeorm';

/**
 * The key sample types are matched on: names are compared ignoring case and
 * surrounding spaces, within a project and across projects (statistics).
 */
export const sampleTypeNameKey = (name: string): string =>
  name.trim().toLowerCase();

/** SQL form of sampleTypeNameKey for a column, e.g. `sampletype.name`. */
export const sampleTypeNameKeySql = (column: string): string =>
  `LOWER(TRIM(${column}))`;

/**
 * Name keys from a query param holding one name or an array of them. Commas
 * are not separators: a name can contain one, e.g. "Swab, nasal".
 */
export const toSampleTypeNameKeys = (value: unknown): string[] => {
  const raw = Array.isArray(value) ? value : value ? [value] : [];
  return raw.map((v) => sampleTypeNameKey(String(v))).filter(Boolean);
};

/**
 * The project's sample type with this name (ignoring case and surrounding
 * spaces), preferring an active one. Deleted types are ignored.
 */
export const findProjectSampleTypeByName = (
  manager: EntityManager,
  projectId: string,
  name: string,
): Promise<SampleType | null> =>
  manager
    .getRepository(SampleType)
    .createQueryBuilder('sampleType')
    .where('sampleType.projectId = :projectId', { projectId })
    .andWhere(`${sampleTypeNameKeySql('sampleType.name')} = :key`, {
      key: sampleTypeNameKey(name),
    })
    .andWhere('sampleType.status != :deleted', { deleted: StatusType.DELETED })
    // An active type wins over a turned-off one with the same name.
    .orderBy(`CASE WHEN sampleType.status = :active THEN 0 ELSE 1 END`)
    .setParameter('active', StatusType.ACTIVE)
    .getOne();

/**
 * Finds the sample type a new sample in `projectId` should use.
 *
 * 1. An id of one of the project's own types is used as is.
 * 2. An id of a shared type (from before sample types were per project, still
 *    cached by older mobile builds and in visits queued offline) or of another
 *    project's type is matched by name to the project's own type.
 * 3. A name is matched exactly, ignoring case and surrounding spaces.
 *
 * Returns null when no sample type was given. Throws when nothing matches.
 */
export async function resolveProjectSampleType(
  manager: EntityManager,
  projectId: string,
  input: string | null | undefined,
): Promise<SampleType | null> {
  const value = typeof input === 'string' ? input.trim() : input;
  if (!value) return null;

  let label = value;
  if (isUUID(value)) {
    const byId = await manager
      .getRepository(SampleType)
      .findOne({ where: { id: value } });
    if (byId && byId.projectId === projectId) return byId;
    if (!byId) throw new BadRequestException('Sample type not found');
    label = byId.name;
  }

  const byName = await findProjectSampleTypeByName(manager, projectId, label);
  if (byName) return byName;

  throw new BadRequestException(
    `Sample type "${label}" is not set up for this project`,
  );
}
