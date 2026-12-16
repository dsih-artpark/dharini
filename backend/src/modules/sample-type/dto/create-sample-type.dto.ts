import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { StatusType } from '../../../common/enums/status.enum';

// A sample type in one project's own list.
export class CreateSampleTypeDto {
  @ApiProperty({
    description:
      'Name, unique within the project (ignoring case and surrounding spaces)',
    example: 'Blood',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({
    description: 'Surveillance type id',
    example: 'Clinical surveillanceTypeId',
  })
  @IsUUID()
  surveillanceType: string;

  @ApiProperty({
    description: 'Dynamic emoji for the sample type',
    example: '🚰',
    required: false,
  })
  @IsString()
  @IsOptional()
  emojiIcon?: string;

  @ApiProperty({
    description: 'Abbreviation for the sample type',
    example: 'CL',
    required: false,
  })
  @IsString()
  @IsOptional()
  abbreviation?: string;

  @ApiProperty({
    description:
      "Applicable disease short names; must be among the project's diseases",
    example: ['AI', 'FMD'],
    required: false,
    isArray: true,
    type: String,
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  diseaseShortNames?: string[];

  @ApiProperty({
    description:
      'Turned-off types stay on existing samples but are not offered',
    enum: [StatusType.ACTIVE, StatusType.INACTIVE],
    required: false,
  })
  @IsIn([StatusType.ACTIVE, StatusType.INACTIVE])
  @IsOptional()
  status?: StatusType.ACTIVE | StatusType.INACTIVE;
}
