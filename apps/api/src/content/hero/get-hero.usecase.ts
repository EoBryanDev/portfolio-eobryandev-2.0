import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { TApiVersion } from '../shared/content.dto';
import { withContentSpan } from '../shared/content-span';
import { toImageV1 } from '../shared/image.mapper';
import type { IHeroV1Dto } from './hero.dto';
import { HERO_REPOSITORY, type IHeroRepository } from './hero.repository';

@Injectable()
export class GetHeroUseCase {
  constructor(
    @Inject(HERO_REPOSITORY) private readonly repository: IHeroRepository,
  ) {}

  execute(version: TApiVersion): Promise<IHeroV1Dto> {
    return withContentSpan('hero', version, async (setAttributes) => {
      const { profile, education } = await this.repository.getHeroSnapshot();
      if (!profile) throw new NotFoundException();
      const { url, alt, width, height } = profile.image;
      const portrait = toImageV1(url, alt, width, height);
      setAttributes({
        'content.hero.has_education': education !== null,
        'content.hero.has_portrait': portrait !== null,
        'db.snapshot': true,
      });
      return {
        location: profile.location,
        role: profile.role,
        education: education && {
          careerEntryId: education.careerEntryId,
          fieldOfStudy: education.fieldOfStudy,
          institution: education.institution,
          endYear: education.endYear,
          label: education.label,
        },
        portrait,
      };
    });
  }
}
