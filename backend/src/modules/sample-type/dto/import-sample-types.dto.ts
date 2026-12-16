import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';

export class ImportSampleTypesDto {
  @ApiProperty({
    description: 'Names picked from the import options of the project',
    example: ['Blood', 'Soil'],
    isArray: true,
    type: String,
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  names: string[];
}
