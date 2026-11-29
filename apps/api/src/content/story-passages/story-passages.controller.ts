import { Controller, Get, Req, Res, Version } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendContent } from '../shared/content-response';
import { GetStoryPassagesUseCase } from './get-story-passages.usecase';

@Controller()
export class StoryPassagesController {
  constructor(private readonly getStoryPassages: GetStoryPassagesUseCase) {}

  @Version('1')
  @Get('story-passages')
  async get(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendContent(req, res, await this.getStoryPassages.execute('1'));
  }
}
