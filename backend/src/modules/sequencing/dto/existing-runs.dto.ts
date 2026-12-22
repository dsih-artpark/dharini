import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  isExistingSample,
  SourceType,
} from '../../../entities/sequencing-submission.entity';

export class RunSampleDto {
  @IsEnum(SourceType)
  sourceType: SourceType;

  /** The sample's barcode, a new sample's ID, or an NCBI accession. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  sampleId: string;

  @ValidateIf((o) => isExistingSample(o.sourceType))
  @IsUUID()
  labTestId?: string | null;
}

/** The samples about to be run, with the project and pipeline chosen for them. */
export class ExistingRunsDto {
  @IsString()
  @IsNotEmpty()
  projectId: string;

  @IsString()
  @IsNotEmpty()
  pipelineId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RunSampleDto)
  samples: RunSampleDto[];
}
