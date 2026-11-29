import { Controller, Get, Req, Res, Version } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendContent } from '../shared/content-response';
import { GetTechStackUseCase } from './get-tech-stack.usecase';

@Controller()
export class TechStackController {
  constructor(private readonly getTechStack: GetTechStackUseCase) {}

  @Version('1')
  @Get('tech-stack')
  async get(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendContent(req, res, await this.getTechStack.execute('1'));
  }
}
