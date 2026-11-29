import { Inject, Injectable } from '@nestjs/common';
import type { TApiVersion } from '../shared/content.dto';
import { withContentSpan } from '../shared/content-span';
import { toImageV1 } from '../shared/image.mapper';
import type { Project } from './project.entity';
import {
  type IProjectRepository,
  PROJECT_REPOSITORY,
} from './project.repository';
import type { IProjectsV1Dto, IProjectV1Dto } from './projects.dto';

/** Allowlist mapper: only contract fields leave the entity (SR-API-7). */
export function toProjectV1(project: Project): IProjectV1Dto {
  const { url, alt, width, height } = project.image;
  return {
    id: project.slug,
    title: project.title,
    description: project.description,
    tags: [...project.tags],
    githubUrl: project.githubUrl,
    liveUrl: project.liveUrl,
    isFeatured: project.isFeatured,
    image: toImageV1(url, alt, width, height),
    order: project.sortOrder,
  };
}

const MAPPERS: Record<
  TApiVersion,
  (projects: readonly Project[]) => IProjectsV1Dto
> = {
  '1': (projects) => ({ projects: projects.map(toProjectV1) }),
};

@Injectable()
export class GetProjectsUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly repository: IProjectRepository,
  ) {}

  execute(version: TApiVersion): Promise<IProjectsV1Dto> {
    return withContentSpan('projects', version, async (setAttributes) => {
      const projects = await this.repository.findAll();
      setAttributes({ 'content.item_count': projects.length });
      return MAPPERS[version](projects);
    });
  }
}
