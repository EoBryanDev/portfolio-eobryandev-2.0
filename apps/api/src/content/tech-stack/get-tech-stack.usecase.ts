import { Inject, Injectable } from '@nestjs/common';
import type { TApiVersion } from '../shared/content.dto';
import { withContentSpan } from '../shared/content-span';
import {
  type ITechCategoryRepository,
  TECH_CATEGORY_REPOSITORY,
} from './tech-category.repository';
import type { ITechStackV1Dto } from './tech-stack.dto';
import { toTechStackV1 } from './tech-stack.mapper';

const MAPPERS: Record<TApiVersion, typeof toTechStackV1> = {
  '1': toTechStackV1,
};

@Injectable()
export class GetTechStackUseCase {
  constructor(
    @Inject(TECH_CATEGORY_REPOSITORY)
    private readonly repository: ITechCategoryRepository,
  ) {}

  execute(version: TApiVersion): Promise<ITechStackV1Dto> {
    return withContentSpan('tech-stack', version, async (setAttributes) => {
      const categories = await this.repository.findAllWithSkills();
      const dto = MAPPERS[version](categories);
      setAttributes({
        'content.item_count': categories.length,
      });
      return dto;
    });
  }
}
