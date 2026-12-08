import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * The land area each livestock census district's head counts cover, loaded
 * from livestock-census-district-areas.csv. GeoLens divides the counts in
 * bio_livestock_census by it to show animals per sq km.
 *
 * Kept per census year because districts are split and merged between
 * censuses: the area has to be the district's as the census counted it, not
 * that of its present-day outline. A district without a row has no density.
 */
@Entity('bio_livestock_census_areas')
@Unique('UQ_bio_livestock_census_areas_district', [
  'censusYear',
  'lgdDistrictCode',
])
export class BioLivestockCensusArea {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Census the area belongs to; matches bio_livestock_census.censusYear. */
  @Column({ type: 'smallint' })
  censusYear: number;

  /** LGD district code; matches bio_livestock_census.lgdDistrictCode. */
  @Column({ type: 'varchar', length: 10 })
  lgdDistrictCode: string;

  @Column({ type: 'double precision' })
  areaSqKm: number;

  /** Shown with the density, e.g. why this district's needs care. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  note: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
