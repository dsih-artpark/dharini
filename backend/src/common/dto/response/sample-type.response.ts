import { Type } from 'class-transformer';
import { SampleType } from './base.response';

class SampleTypeResponseData extends SampleType {}

export class SampleTypeResponse {
  success: boolean;
  message: string;
  @Type(() => SampleTypeResponseData)
  data: SampleTypeResponseData;
}

export class ListSampleTypeResponse {
  success: boolean;
  message: string;
  @Type(() => SampleTypeResponseData)
  data: SampleTypeResponseData[];
}

export class ListProjectSampleTypeResponse extends ListSampleTypeResponse {
  /** Whether the caller may add and edit this project's sample types. */
  canManage: boolean;
}

export class SampleTypeNameSuggestionsResponse {
  success: boolean;
  message: string;
  /** Names used by the workspace's other projects. */
  data: string[];
}

export class SampleTypeImportOption {
  name: string;
  emojiIcon: string;
  diseaseShortNames: string[];
  /** Name of the surveillance type, e.g. Clinical. */
  surveillanceType: string;
  /** The project already has a sample type with this name. */
  added: boolean;
}

export class SampleTypeImportOptionsResponse {
  success: boolean;
  message: string;
  @Type(() => SampleTypeImportOption)
  data: SampleTypeImportOption[];
}

export class ConvertExcelResponse {
  success: boolean;
  message: string;
}
