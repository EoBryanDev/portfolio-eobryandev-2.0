import { Inject, Injectable } from '@nestjs/common';
import type { TApiVersion } from '../shared/content.dto';
import { withContentSpan } from '../shared/content-span';
import type { ICareerV1Dto } from './career.dto';
import { toCareerV1 } from './career.mapper';
import {
  CAREER_ENTRY_REPOSITORY,
  type ICareerEntryRepository,
} from './career-entry.repository';

@Injectable()
export class GetCareerUseCase {
  private readonly mappers = { '1': toCareerV1 } as const;

  constructor(
    @Inject(CAREER_ENTRY_REPOSITORY)
    private readonly repository: ICareerEntryRepository,
  ) {}

  execute(version: TApiVersion): Promise<ICareerV1Dto> {
    return withContentSpan('career', version, async (setAttributes) => {
      const entries = await this.repository.findAll();
      setAttributes({ 'content.item_count': entries.length });
      return this.mappers[version](entries);
    });
  }
}
