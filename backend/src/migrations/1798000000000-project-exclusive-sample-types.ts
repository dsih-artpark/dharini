import { MigrationInterface, QueryRunner } from 'typeorm';

// Sample types become exclusive to a project.
//
// Before this, sample_types was one list shared by every project. Each project
// now gets its own copy of the shared types it needs:
//   - every type its samples already use, and
//   - every active type for the project's diseases: the disease list is empty
//     or overlaps the project's diseases. A project with no diseases set gets
//     every active type. Surveillance type is not checked: collectors pick
//     Clinical or Environmental on each visit, whatever the project is set to.
// Its samples are then moved onto those copies.
//
// Shared types with the same name (ignoring case and surrounding spaces) are
// merged into one copy per project, so the unique name index below can be
// created. The copy takes its fields from the active row with the most
// samples in that project.
//
// The shared rows stay, with "projectId" NULL. Nothing lists them any more;
// they are kept so sample type ids cached by older mobile builds, or queued
// offline before this release, can still be matched by name to the visit's
// project (see resolveProjectSampleType).
//
// Guarded so it can run on a database where TypeORM synchronize has already
// added the column (development), and run again without effect.
export class ProjectExclusiveSampleTypes1798000000000 implements MigrationInterface {
  name = 'ProjectExclusiveSampleTypes1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sample_types" ADD COLUMN IF NOT EXISTS "projectId" text`,
    );
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_sample_types_project_id'
        ) THEN
          ALTER TABLE "sample_types"
            ADD CONSTRAINT "FK_sample_types_project_id"
            FOREIGN KEY ("projectId") REFERENCES "projects"("id")
            ON DELETE NO ACTION ON UPDATE NO ACTION;
        END IF;
      END $$
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_sample_types_project_id" ON "sample_types" ("projectId")`,
    );

    // (project, shared type) pairs that need a project copy.
    await queryRunner.query(`
      CREATE TEMP TABLE "_st_map" (
        "project_id" text NOT NULL,
        "shared_id" uuid NOT NULL,
        "name_key" text NOT NULL,
        PRIMARY KEY ("project_id", "shared_id")
      )
    `);

    // Types the project's samples already use.
    await queryRunner.query(`
      INSERT INTO "_st_map" ("project_id", "shared_id", "name_key")
      SELECT DISTINCT s."projectId", st."id", lower(trim(st."name"))
      FROM "samples" s
      JOIN "sample_types" st ON st."id" = s."sampleTypeId"
      WHERE st."projectId" IS NULL
    `);

    // Active types for the project's diseases.
    await queryRunner.query(`
      INSERT INTO "_st_map" ("project_id", "shared_id", "name_key")
      SELECT p."id", st."id", lower(trim(st."name"))
      FROM "projects" p
      JOIN "sample_types" st
        ON st."projectId" IS NULL AND st."status" = 'active'
      WHERE p."status" <> 'deleted'
        AND (
          st."diseaseShortNames" IS NULL
          OR cardinality(st."diseaseShortNames") = 0
          OR NOT EXISTS (
            SELECT 1 FROM "project_diseases" pd WHERE pd."project_id" = p."id"
          )
          OR EXISTS (
            SELECT 1 FROM "project_diseases" pd
            JOIN "diseases" d ON d."id" = pd."disease_id"
            WHERE pd."project_id" = p."id"
              AND d."shortName" = ANY (st."diseaseShortNames")
          )
        )
      ON CONFLICT DO NOTHING
    `);

    // One copy per (project, name). "reuse" marks a name the project already
    // has (a second run of this migration), whose existing row is used as is.
    await queryRunner.query(`
      CREATE TEMP TABLE "_st_copy" AS
      WITH "usage" AS (
        SELECT "projectId" AS "project_id", "sampleTypeId" AS "shared_id",
               count(*) AS "n"
        FROM "samples"
        WHERE "sampleTypeId" IS NOT NULL
        GROUP BY 1, 2
      )
      SELECT DISTINCT ON (m."project_id", m."name_key")
        m."project_id",
        m."name_key",
        m."shared_id" AS "source_id",
        uuid_generate_v4() AS "new_id",
        false AS "reuse"
      FROM "_st_map" m
      JOIN "sample_types" st ON st."id" = m."shared_id"
      LEFT JOIN "usage" u
        ON u."project_id" = m."project_id" AND u."shared_id" = m."shared_id"
      ORDER BY m."project_id", m."name_key",
               (st."status" = 'active') DESC,
               COALESCE(u."n", 0) DESC,
               st."createdAt", st."id"
    `);
    await queryRunner.query(`
      UPDATE "_st_copy" c
      SET "new_id" = existing."id", "reuse" = true
      FROM "sample_types" existing
      WHERE existing."projectId" = c."project_id"
        AND lower(trim(existing."name")) = c."name_key"
        AND existing."status" <> 'deleted'
    `);

    await queryRunner.query(`
      INSERT INTO "sample_types" (
        "id", "name", "emojiIcon", "diseaseShortNames", "abbreviation",
        "surveillanceTypeId", "status", "projectId", "createdAt", "updatedAt"
      )
      SELECT c."new_id", st."name", st."emojiIcon", st."diseaseShortNames",
             st."abbreviation", st."surveillanceTypeId", st."status",
             c."project_id", now(), now()
      FROM "_st_copy" c
      JOIN "sample_types" st ON st."id" = c."source_id"
      WHERE NOT c."reuse"
    `);

    // Move samples onto their project's copy.
    await queryRunner.query(`
      UPDATE "samples" s
      SET "sampleTypeId" = c."new_id"
      FROM "_st_map" m
      JOIN "_st_copy" c
        ON c."project_id" = m."project_id" AND c."name_key" = m."name_key"
      WHERE s."sampleTypeId" = m."shared_id"
        AND s."projectId" = m."project_id"
    `);

    const [{ left }] = await queryRunner.query(`
      SELECT count(*)::int AS "left"
      FROM "samples" s
      JOIN "sample_types" st ON st."id" = s."sampleTypeId"
      WHERE st."projectId" IS NULL
    `);
    if (left > 0) {
      throw new Error(
        `${left} samples still point at a shared sample type after the move`,
      );
    }

    await queryRunner.query(`DROP TABLE "_st_copy"`);
    await queryRunner.query(`DROP TABLE "_st_map"`);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_sample_types_project_name"
      ON "sample_types" ("projectId", lower(trim("name")))
      WHERE "projectId" IS NOT NULL AND "status" <> 'deleted'
    `);
  }

  // Puts samples back on shared rows. A name that only exists in projects gets
  // one of its project rows turned back into a shared row. Edits made to
  // project lists after release are lost.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_sample_types_project_name"`,
    );

    await queryRunner.query(`
      UPDATE "sample_types"
      SET "projectId" = NULL
      WHERE "id" IN (
        SELECT DISTINCT ON (lower(trim(p."name"))) p."id"
        FROM "sample_types" p
        WHERE p."projectId" IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM "sample_types" l
            WHERE l."projectId" IS NULL
              AND lower(trim(l."name")) = lower(trim(p."name"))
          )
        ORDER BY lower(trim(p."name")), p."createdAt", p."id"
      )
    `);

    await queryRunner.query(`
      UPDATE "samples" s
      SET "sampleTypeId" = (
        SELECT l."id" FROM "sample_types" l
        WHERE l."projectId" IS NULL
          AND lower(trim(l."name")) = lower(trim(p."name"))
        ORDER BY l."createdAt", l."id"
        LIMIT 1
      )
      FROM "sample_types" p
      WHERE s."sampleTypeId" = p."id" AND p."projectId" IS NOT NULL
    `);

    await queryRunner.query(
      `DELETE FROM "sample_types" WHERE "projectId" IS NOT NULL`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_sample_types_project_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sample_types" DROP CONSTRAINT IF EXISTS "FK_sample_types_project_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sample_types" DROP COLUMN IF EXISTS "projectId"`,
    );
  }
}
