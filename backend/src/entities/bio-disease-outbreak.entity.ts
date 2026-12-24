import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Disease outbreak figures per state and half-year, as reported to WAHIS
 * (World Organisation for Animal Health). Behind the GeoLens "Outbreak"
 * layer; loaded from the files listed in seed-geolens.ts.
 *
 * One row per figure: `metric` says what `value` counts, so values of
 * different metrics must never be added together. The source also has a row
 * for every figure that was not reported; those have no value and are not
 * stored. A stored 0 was reported as 0.
 *
 * `serotype` and `species` are '' where the source leaves them blank, not
 * null, so that the unique constraint covers those rows too.
 */
@Entity('bio_disease_outbreaks')
@Unique('UQ_bio_disease_outbreaks_row', [
  'disease',
  'lgdStateCode',
  'year',
  'semester',
  'serotype',
  'animalCategory',
  'species',
  'metric',
])
export class BioDiseaseOutbreak {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** "AI" (avian influenza) or "FMD" (foot and mouth disease). */
  @Column({ type: 'varchar', length: 20 })
  disease: string;

  /** LGD state code, as in the source: Daman and Diu is 25 before 2020. */
  @Column({ type: 'varchar', length: 10 })
  lgdStateCode: string;

  @Column({ type: 'varchar', length: 100 })
  stateName: string;

  @Column({ type: 'smallint' })
  year: number;

  /** "jan-jun" or "jul-dec". */
  @Column({ type: 'varchar', length: 10 })
  semester: string;

  /** E.g. "H5N1" or "O"; several are kept together, as in "A;O". */
  @Column({ type: 'varchar', length: 50, default: '' })
  serotype: string;

  /** "domestic", "wild" or "both animal categories". */
  @Column({ type: 'varchar', length: 30 })
  animalCategory: string;

  /** E.g. "cattle". Blank on most outbreak counts, which cover all species. */
  @Column({ type: 'varchar', length: 50, default: '' })
  species: string;

  /**
   * What `value` counts: "outbreaks", "cases", "deaths", "susceptible",
   * "vaccinated", "slaughtered" or "killed_and_disposed_of".
   */
  @Column({ type: 'varchar', length: 30 })
  metric: string;

  @Column({ type: 'integer' })
  value: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
