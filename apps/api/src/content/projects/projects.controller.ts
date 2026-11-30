import { Controller, Get, Req, Res, Version } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendContent } from '../shared/content-response';
import { GetProjectsUseCase } from './get-projects.usecase';

@Controller()
export class ProjectsController {
  constructor(private readonly getProjects: GetProjectsUseCase) {}

  @Version('1')
  @Get('projects')
  async list(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendContent(req, res, await this.getProjects.execute('1'));
  }
}
