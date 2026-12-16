import {
  Body,
  Controller,
  Get,
  Param,
  ParseBoolPipe,
  Patch,
  Post,
  Query,
  Req,
  SerializeOptions,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { AppAbility } from 'src/common/casl/abitlity.factory';
import { CheckPolicies } from 'src/common/decorators/check-policy.decorator';
import {
  ListProjectSampleTypeResponse,
  ListSampleTypeResponse,
  SampleTypeImportOptionsResponse,
  SampleTypeNameSuggestionsResponse,
  SampleTypeResponse,
} from 'src/common/dto/response/sample-type.response';
import { Action } from 'src/common/enums/action.enum';
import { PoliciesGuard } from 'src/common/guards/casl-policies.guard';
import { CreateSampleTypeDto } from './dto/create-sample-type.dto';
import { ImportSampleTypesDto } from './dto/import-sample-types.dto';
import { UpdateSampleTypeDto } from './dto/update-sample-type.dto';
import { SampleTypeService } from './sample-type.service';

// Each project's own sample types. Anyone who can reach the project may read
// them; the service decides who may change them (SampleTypeService.canManage),
// because project admins hold team roles that carry no sample-type permission.
@ApiBearerAuth()
@UseGuards(PoliciesGuard)
@CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'project'))
@ApiParam({ name: 'projectId', type: String, description: 'Project id' })
@Controller('projects/:projectId/sample-types')
export class ProjectSampleTypeController {
  constructor(private readonly sampleTypeService: SampleTypeService) {}

  @Get()
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Also return turned-off types (for the admin page)',
  })
  @SerializeOptions({
    type: ListProjectSampleTypeResponse,
    exposeDefaultValues: true,
  })
  async findAll(
    @Param('projectId') projectId: string,
    @Query('includeInactive', new ParseBoolPipe({ optional: true }))
    includeInactive: boolean | undefined,
    @Req() req,
  ): Promise<ListProjectSampleTypeResponse> {
    const { data, canManage } = await this.sampleTypeService.listForProject(
      projectId,
      req.user,
      !!includeInactive,
    );
    return {
      success: true,
      message: 'Sample types fetched successfully',
      data,
      canManage,
    };
  }

  @Get('name-suggestions')
  async nameSuggestions(
    @Param('projectId') projectId: string,
  ): Promise<SampleTypeNameSuggestionsResponse> {
    return {
      success: true,
      message: 'Sample type names fetched successfully',
      data: await this.sampleTypeService.nameSuggestions(projectId),
    };
  }

  @Get('import-options')
  async importOptions(
    @Param('projectId') projectId: string,
    @Req() req,
  ): Promise<SampleTypeImportOptionsResponse> {
    return {
      success: true,
      message: 'Sample types to import fetched successfully',
      data: await this.sampleTypeService.importOptions(projectId, req.user),
    };
  }

  @Post('import')
  @SerializeOptions({ type: ListSampleTypeResponse, exposeDefaultValues: true })
  async import(
    @Param('projectId') projectId: string,
    @Body() importSampleTypesDto: ImportSampleTypesDto,
    @Req() req,
  ): Promise<ListSampleTypeResponse> {
    return {
      success: true,
      message: 'Sample types imported successfully',
      data: await this.sampleTypeService.importForProject(
        projectId,
        importSampleTypesDto.names,
        req.user,
      ),
    };
  }

  @Post()
  @SerializeOptions({ type: SampleTypeResponse, exposeDefaultValues: true })
  async create(
    @Param('projectId') projectId: string,
    @Body() createSampleTypeDto: CreateSampleTypeDto,
    @Req() req,
  ): Promise<SampleTypeResponse> {
    const sampleType = await this.sampleTypeService.createForProject(
      projectId,
      createSampleTypeDto,
      req.user,
    );
    return {
      success: true,
      message: 'Sample type created successfully',
      data: sampleType,
    };
  }

  @Patch(':sampleTypeId')
  @ApiParam({ name: 'sampleTypeId', type: String })
  @SerializeOptions({ type: SampleTypeResponse, exposeDefaultValues: true })
  async update(
    @Param('projectId') projectId: string,
    @Param('sampleTypeId') sampleTypeId: string,
    @Body() updateSampleTypeDto: UpdateSampleTypeDto,
    @Req() req,
  ): Promise<SampleTypeResponse> {
    const sampleType = await this.sampleTypeService.updateForProject(
      projectId,
      sampleTypeId,
      updateSampleTypeDto,
      req.user,
    );
    return {
      success: true,
      message: 'Sample type updated successfully',
      data: sampleType,
    };
  }
}
