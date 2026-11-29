import type { Project } from './project.entity';

export const PROJECT_REPOSITORY = Symbol('PROJECT_REPOSITORY');

export interface IProjectRepository {
  /** All projects ordered by `sort_order` ascending. */
  findAll(): Promise<readonly Project[]>;
}
