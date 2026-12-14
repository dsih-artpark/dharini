import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';

import { AppAbility } from 'src/common/casl/abitlity.factory';
import { CheckPolicies } from 'src/common/decorators/check-policy.decorator';
import { ServiceScoped } from 'src/common/decorators/tenant-scope.decorator';
import { Action } from 'src/common/enums/action.enum';
import { PoliciesGuard } from 'src/common/guards/casl-policies.guard';

import { SequencingJobsService } from '../sequencing-jobs.service';
import { PopulationAnalysisService } from './population-analysis.service';
import { RunPopulationAnalysisDto } from './dto/run-population-analysis.dto';

/**
 * Sequencing → Population analysis. Read-only: comparing runs changes
 * nothing, so both routes need only `read` on `sequencing` (the POST carries
 * the selected run ids in its body, which can be long).
 *
 * Kept under the /sequencing prefix with two-segment paths, so neither can
 * be taken for SequencingController's `GET /sequencing/:id`.
 */
@ApiBearerAuth()
@UseGuards(PoliciesGuard)
@Controller('sequencing/population-analysis')
export class PopulationAnalysisController {
  constructor(
    private readonly sequencingService: SequencingJobsService,
    private readonly populationAnalysis: PopulationAnalysisService,
  ) {}

  @Get('runs')
  @ServiceScoped(
    'PopulationAnalysisService.listRuns filters every run through SequencingJobsService.isAccessible, the same rule as GET /sequencing',
  )
  @CheckPolicies((ability: AppAbility) =>
    ability.can(Action.Read, 'sequencing'),
  )
  async listRuns(@Req() req, @Query('workspaceId') workspaceId?: string) {
    const ctx = await this.sequencingService.accessContext(
      req.user,
      workspaceId,
    );
    const data = await this.populationAnalysis.listRuns(ctx);
    return { success: true, data };
  }

  @Post('run')
  @ServiceScoped(
    'PopulationAnalysisService.run only compares runs that listRuns returns for this caller, and 404s any other id',
  )
  @CheckPolicies((ability: AppAbility) =>
    ability.can(Action.Read, 'sequencing'),
  )
  async run(@Req() req, @Body() dto: RunPopulationAnalysisDto) {
    const ctx = await this.sequencingService.accessContext(
      req.user,
      dto.workspaceId,
    );
    const data = await this.populationAnalysis.run(ctx, dto.jobIds);
    return { success: true, data };
  }
}
