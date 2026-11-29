import { Controller, Get, Req, Res, Version } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendContent } from '../shared/content-response';
import { GetHeroUseCase } from './get-hero.usecase';

@Controller()
export class HeroController {
  constructor(private readonly getHero: GetHeroUseCase) {}

  @Version('1')
  @Get('hero')
  async get(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendContent(req, res, await this.getHero.execute('1'));
  }
}
