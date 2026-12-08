import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `bio_livestock_census`, the district-level livestock head counts
 * (20th Livestock Census, 2019) behind the GeoLens "Livestock census" layer.
 * Seeded from 20th-livestock-census-district-level.csv, which each deployment
 * supplies in its geolens-data folder (see DATA_SOURCES.md).
 */
export class AddBioLivestockCensusTable1798000000000 implements MigrationInterface {
  name = 'AddBioLivestockCensusTable1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "bio_livestock_census" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "censusYear" smallint NOT NULL,
        "lgdStateCode" character varying(10) NOT NULL,
        "stateName" character varying(100) NOT NULL,
        "lgdDistrictCode" character varying(10) NOT NULL,
        "districtName" character varying(100) NOT NULL,
        "locality" character varying(10) NOT NULL,
        "sex" character varying(10) NOT NULL,
        "species" character varying(20) NOT NULL,
        "count" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_bio_livestock_census_row" UNIQUE ("censusYear", "lgdDistrictCode", "locality", "sex", "species"),
        CONSTRAINT "PK_bio_livestock_census" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_bio_livestock_census_district" ON "bio_livestock_census" ("lgdDistrictCode")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_bio_livestock_census_species" ON "bio_livestock_census" ("species")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "bio_livestock_census"`);
  }
}
