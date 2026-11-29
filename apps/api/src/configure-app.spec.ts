import type { AddressInfo } from 'node:net';
import {
  Controller,
  Get,
  type INestApplication,
  Version,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from './configure-app';

@Controller()
class PlainController {
  @Version('1')
  @Get('plain')
  plain(): { ok: true } {
    return { ok: true };
  }
}

describe('configureApp etag', () => {
  it('disables the implicit Express weak ETag and its 304', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PlainController],
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication({
      bodyParser: false,
      logger: false,
    });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

    const first = await fetch(`${base}/plain`);
    const second = await fetch(`${base}/plain`, {
      headers: { 'If-None-Match': 'W/"anything"' },
    });
    await app.close();

    expect(first.headers.get('etag')).toBeNull();
    expect(second.status).toBe(200);
  });
});
