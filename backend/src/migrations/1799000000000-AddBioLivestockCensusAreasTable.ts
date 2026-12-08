import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `bio_livestock_census_areas`, the district areas behind the density
 * view of the GeoLens "Livestock census" layer. Seeded from
 * livestock-census-district-areas.csv, which each deployment supplies in its
 * geolens-data folder (see DATA_SOURCES.md).
 */
export class AddBioLivestockCensusAreasTable1799000000000 implements MigrationInterface {
  name = 'AddBioLivestockCensusAreasTable1799000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "bio_livestock_census_areas" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "censusYear" smallint NOT NULL,
        "lgdDistrictCode" character varying(10) NOT NULL,
        "areaSqKm" double precision NOT NULL,
        "note" character varying(255),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_bio_livestock_census_areas_district" UNIQUE ("censusYear", "lgdDistrictCode"),
        CONSTRAINT "PK_bio_livestock_census_areas" PRIMARY KEY ("id")
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "bio_livestock_census_areas"`,
    );
  }
}
