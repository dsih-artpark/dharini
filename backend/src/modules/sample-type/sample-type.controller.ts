import {
  Controller,
  Get,
  Param,
  Req,
  SerializeOptions,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { SampleTypeService } from './sample-type.service';
import {
  ListSampleTypeResponse,
  SampleTypeResponse,
} from 'src/common/dto/response/sample-type.response';

import { PoliciesGuard } from 'src/common/guards/casl-policies.guard';
import { ServiceScoped } from 'src/common/decorators/tenant-scope.decorator';
import {
  AnyAuthenticated,
  CheckPolicies,
} from 'src/common/decorators/check-policy.decorator';

// Sample types belong to projects and are managed under
// /projects/:projectId/sample-types. These read-only routes remain for mobile
// builds from before that, which load one list for all their projects.
@ApiBearerAuth()
@UseGuards(PoliciesGuard)
@ServiceScoped(
  "SampleTypeService.findForUser/findOneForUser return only the caller's reachable projects' types",
)
@Controller('sample-type')
export class SampleTypeController {
  constructor(private readonly sampleTypeService: SampleTypeService) {}

  // Every role that can reach a project may see its sample types; the
  // service filters to those projects.
  @CheckPolicies(AnyAuthenticated)
  @Get()
  @SerializeOptions({ type: ListSampleTypeResponse, exposeDefaultValues: true })
  async findAll(@Req() req): Promise<ListSampleTypeResponse> {
    const sampleTypes = await this.sampleTypeService.findForUser(req.user);
    return {
      success: true,
      message: 'Sample types fetched successfully',
      data: sampleTypes,
    };
  }

  @CheckPolicies(AnyAuthenticated)
  @Get(':id')
  @ApiParam({ name: 'id', type: String, description: 'Sample type UUID' })
  @SerializeOptions({ type: SampleTypeResponse, exposeDefaultValues: true })
  async findOne(
    @Param('id') id: string,
    @Req() req,
  ): Promise<SampleTypeResponse> {
    const sampleType = await this.sampleTypeService.findOneForUser(
      id,
      req.user,
    );
    return {
      success: true,
      message: 'Sample type fetched successfully',
      data: sampleType,
    };
  }
}
