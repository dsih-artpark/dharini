import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Livestock Census entity — district-level head counts, loaded from
 * 20th-livestock-census-district-level.csv (20th Livestock Census, 2019).
 *
 * One row per district × locality (rural/urban) × sex × species, exactly as
 * the source breaks it down; the GeoLens layer sums them per district.
 *
 * CSV columns kept: year, state.lgd_code, state.name, district.lgd_code,
 * district.name, locality, sex, species, count. The rest (state.ID,
 * district.ID, sourceDocument, sourceSheetRef, sourceGranularity,
 * aggregationMethod) are either derivable from the LGD codes or the same
 * on every row, so they are not stored.
 */
@Entity('bio_livestock_census')
@Unique('UQ_bio_livestock_census_row', [
  'censusYear',
  'lgdDistrictCode',
  'locality',
  'sex',
  'species',
])
export class BioLivestockCensus {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Census reference year, e.g. 2019 for the 20th Livestock Census. */
  @Column({ type: 'smallint' })
  censusYear: number;

  /**
   * LGD (Local Government Directory) codes. Kept as plain columns, like
   * bio_cattle_markets: they line up with the `regions` primary keys
   * (`state_<code>`, `district_<code>`) and with the district outlines the
   * GeoLens map draws, without tying this reference layer to tenant data.
   */
  @Column({ type: 'varchar', length: 10 })
  lgdStateCode: string;

  @Column({ type: 'varchar', length: 100 })
  stateName: string;

  @Index('IDX_bio_livestock_census_district')
  @Column({ type: 'varchar', length: 10 })
  lgdDistrictCode: string;

  @Column({ type: 'varchar', length: 100 })
  districtName: string;

  /** "rural" or "urban". */
  @Column({ type: 'varchar', length: 10 })
  locality: string;

  /** "male" or "female". */
  @Column({ type: 'varchar', length: 10 })
  sex: string;

  /** "cattle", "buffalo", "sheep", "goat" or "pig". */
  @Index('IDX_bio_livestock_census_species')
  @Column({ type: 'varchar', length: 20 })
  species: string;

  /** Head count. */
  @Column({ type: 'integer' })
  count: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
