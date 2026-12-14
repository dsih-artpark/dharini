import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

/** Body of `POST /sequencing/population-analysis/run`. */
export class RunPopulationAnalysisDto {
  /** Sequencing job ids (one finished run per sample) to compare. */
  @IsArray()
  @ArrayMinSize(2, { message: 'Select at least 2 VCFs to compare' })
  @ArrayMaxSize(500, { message: 'Select at most 500 VCFs' })
  @IsUUID('all', { each: true, message: 'Each selected VCF must be a run id' })
  jobIds: string[];

  /** The workspace the runs were picked in; limits the comparison to it. */
  @IsOptional()
  @IsString()
  workspaceId?: string;
}
