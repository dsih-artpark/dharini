import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `bio_disease_outbreaks`, the state-level avian influenza and foot and
 * mouth disease figures (WAHIS) behind the GeoLens "Outbreak" layer. Seeded
 * from CSV files each deployment supplies in its geolens-data folder (see
 * DATA_SOURCES.md).
 */
export class AddBioDiseaseOutbreaksTable1800000000000 implements MigrationInterface {
  name = 'AddBioDiseaseOutbreaksTable1800000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "bio_disease_outbreaks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "disease" character varying(20) NOT NULL,
        "lgdStateCode" character varying(10) NOT NULL,
        "stateName" character varying(100) NOT NULL,
        "year" smallint NOT NULL,
        "semester" character varying(10) NOT NULL,
        "serotype" character varying(50) NOT NULL DEFAULT '',
        "animalCategory" character varying(30) NOT NULL,
        "species" character varying(50) NOT NULL DEFAULT '',
        "metric" character varying(30) NOT NULL,
        "value" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_bio_disease_outbreaks_row" UNIQUE ("disease", "lgdStateCode", "year", "semester", "serotype", "animalCategory", "species", "metric"),
        CONSTRAINT "PK_bio_disease_outbreaks" PRIMARY KEY ("id")
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "bio_disease_outbreaks"`);
  }
}
