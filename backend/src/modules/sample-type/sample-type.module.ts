import { Module } from '@nestjs/common';
import { SampleTypeService } from './sample-type.service';
import { SampleTypeController } from './sample-type.controller';
import { ProjectSampleTypeController } from './project-sample-type.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from 'src/entities/project.entity';
import { SampleType } from 'src/entities/sample-type.entity';
import { SurveillanceType } from 'src/entities/surveillance-type.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SampleType, SurveillanceType, Project])],
  controllers: [SampleTypeController, ProjectSampleTypeController],
  providers: [SampleTypeService],
})
export class SampleTypeModule {}
