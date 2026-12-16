import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Sample } from './sample.entity';
import { StatusType } from '../common/enums/status.enum';
import { SurveillanceType } from './surveillance-type.entity';
import { Project } from './project.entity';
import { Exclude } from 'class-transformer';
import { ApiHideProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Every sample type belongs to exactly one project. Rows with no project are
// the shared list from before sample types were per project: nothing lists
// them, and they are only kept so ids cached on older mobile builds can still
// be matched by name to the visit's project (see resolveProjectSampleType).
//
// Both indexes below are created by migration 1798000000000. They are declared
// with synchronize: false so development schema sync leaves them alone: the
// unique one is on an expression TypeORM cannot describe, and sync drops any
// index the entity does not declare.
@Index('UQ_sample_types_project_name', { synchronize: false })
@Entity('sample_types')
export class SampleType {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @ApiPropertyOptional({
    description: 'Dynamic emoji for the sample type',
    example: '🚰',
  })
  @Column({ nullable: true })
  emojiIcon?: string | null;

  @ApiPropertyOptional({
    description: 'List of applicable disease short names',
    example: ['AI', 'FMD'],
  })
  @Column({ type: 'text', array: true, nullable: true })
  diseaseShortNames?: string[] | null;

  @ApiPropertyOptional({
    description:
      'Abbreviation used in the accession ID. A plain value (CL) is combined ' +
      'with the species abbreviation as {species}/{sampleType}. A value ' +
      'containing a slash (NA/EN) supplies both segments itself and skips the ' +
      'species, which is how environmental sample types are configured.',
    example: 'CL',
  })
  @Column({ nullable: true })
  abbreviation?: string | null;

  @Exclude()
  @ApiHideProperty()
  @OneToMany(() => Sample, (sample) => sample.sampleType)
  samples: Sample[];

  // surveillanceType is intentionally NOT excluded so it appears in API responses.
  @ManyToOne(
    () => SurveillanceType,
    (surveillanceType) => surveillanceType.sampleTypes,
  )
  surveillanceType: SurveillanceType;

  @Exclude()
  @ApiHideProperty()
  @ManyToOne(() => Project, (project) => project.sampleTypes, {
    nullable: true,
  })
  @JoinColumn({
    name: 'projectId',
    foreignKeyConstraintName: 'FK_sample_types_project_id',
  })
  project?: Project | null;

  @ApiPropertyOptional({ description: 'Project this sample type belongs to' })
  @Index('IDX_sample_types_project_id', { synchronize: false })
  @Column({ type: 'text', nullable: true })
  projectId?: string | null;

  @Column({
    type: 'enum',
    enum: StatusType,
    default: StatusType.ACTIVE,
  })
  status: StatusType;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
