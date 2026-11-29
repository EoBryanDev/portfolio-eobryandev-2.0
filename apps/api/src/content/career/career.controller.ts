import { Controller, Get, Req, Res, Version } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendContent } from '../shared/content-response';
import { GetCareerUseCase } from './get-career.usecase';

@Controller()
export class CareerController {
  constructor(private readonly getCareer: GetCareerUseCase) {}

  @Version('1')
  @Get('career')
  async get(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendContent(req, res, await this.getCareer.execute('1'));
  }
}
